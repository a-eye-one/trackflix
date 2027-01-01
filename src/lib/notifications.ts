import webpush from "web-push";
import { prisma } from "@/lib/db";
import {
  currentBadgeYear,
  newSeasonInfo,
  NEW_SEASON_MIN_RATING,
} from "@/lib/logic";

export interface DueNotification {
  seriesId: string;
  title: string;
  season: number;
  platformLabel: string;
}

/** Web Push is on only when VAPID keys are set in the host env
 *  (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / optional VAPID_SUBJECT).
 *  Without them the first-open popup + app badge still work. */
export function vapidPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY || null;
}
export function pushConfigured(): boolean {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

/**
 * Reconcile one user's new-season notifications with the catalog and
 * return the due, unseen ones (batched for one popup / one push).
 *
 * Trigger (Daniel): a show the user rated >= 7 gets a new season out.
 * - Upcoming seasons for rated shows are snapshotted as "pending" on
 *   any state load, so a later catalog refresh that clears the badge /
 *   bumps seasonCount still marks them due (year-only labels have no
 *   premiere date to compare).
 * - A dated label whose premiere has passed is due immediately, even
 *   if the user never opened the app while it was upcoming.
 * - One row per (user, series, season): never repeats. Closing the
 *   popup marks seen. Already-watched-through that season suppresses.
 * - Rating dropping below 7 before the season is out cancels pending.
 *
 * Fail-soft: before the migration lands on a host (Render/Vercel deploy
 * in parallel), the tables may not exist yet — return [] instead of
 * breaking state loads.
 */
export async function syncNotificationsForUser(
  userId: string,
  now: Date = new Date(),
): Promise<DueNotification[]> {
  try {
    const [catalog, reviews, marks, existing] = await Promise.all([
      prisma.series.findMany({
        select: {
          id: true, title: true, platformLabel: true, seasonCount: true,
          newSeason: true, newSeasonLabel: true,
        },
      }),
      prisma.review.findMany({ where: { userId }, select: { seriesId: true, rating: true } }),
      prisma.userSeries.findMany({
        where: { userId },
        select: { seriesId: true, watchedThroughSeason: true },
      }),
      prisma.newSeasonNotification.findMany({ where: { userId } }),
    ]);
    const ratingBy = new Map(reviews.map((r) => [r.seriesId, r.rating]));
    const throughBy = new Map(marks.map((m) => [m.seriesId, m.watchedThroughSeason]));
    const byId = new Map(catalog.map((s) => [s.id, s]));
    const rowByKey = new Map(existing.map((n) => [`${n.seriesId}:${n.season}`, n]));
    const year = currentBadgeYear(now);

    const upserts: Promise<unknown>[] = [];
    const setState = (seriesId: string, season: number, state: string) =>
      upserts.push(
        prisma.newSeasonNotification.upsert({
          where: { userId_seriesId_season: { userId, seriesId, season } },
          create: { userId, seriesId, season, state },
          update: { state },
        }),
      );

    // Candidates from the current catalog labels.
    for (const s of catalog) {
      if (!s.newSeason) continue;
      const info = newSeasonInfo(s.newSeasonLabel, now);
      if (!info) continue;
      // Stale labels from a past badge year never start a notification;
      // pending snapshots below are how those seasons become due.
      if (info.year !== null && info.year < year) continue;
      const rating = ratingBy.get(s.id) ?? null;
      if (rating === null || rating < NEW_SEASON_MIN_RATING) continue;
      if ((throughBy.get(s.id) ?? 0) >= info.season) continue;
      const row = rowByKey.get(`${s.id}:${info.season}`);
      if (row?.state === "seen") continue;
      const due = info.out || s.seasonCount >= info.season;
      const want = due ? "due" : "pending";
      if (row?.state !== want) setState(s.id, info.season, want);
    }

    // Pending snapshots whose label moved on (refresh cleared the badge,
    // pointed at the next season, or bumped seasonCount): season is out.
    for (const row of existing) {
      if (row.state !== "pending") continue;
      const s = byId.get(row.seriesId);
      if (!s) continue;
      const rating = ratingBy.get(row.seriesId) ?? null;
      if (rating === null || rating < NEW_SEASON_MIN_RATING) {
        upserts.push(
          prisma.newSeasonNotification.delete({
            where: {
              userId_seriesId_season: {
                userId, seriesId: row.seriesId, season: row.season,
              },
            },
          }),
        );
        continue;
      }
      if ((throughBy.get(row.seriesId) ?? 0) >= row.season) {
        setState(row.seriesId, row.season, "seen");
        continue;
      }
      const info = s.newSeason ? newSeasonInfo(s.newSeasonLabel, now) : null;
      const stillUpcoming =
        info !== null && info.season === row.season && !info.out &&
        s.seasonCount < row.season;
      if (!stillUpcoming) setState(row.seriesId, row.season, "due");
    }

    // Due but since watched through: suppress without a popup.
    for (const row of existing) {
      if (row.state === "due" && (throughBy.get(row.seriesId) ?? 0) >= row.season) {
        setState(row.seriesId, row.season, "seen");
      }
    }

    if (upserts.length) await Promise.all(upserts);

    const due = await prisma.newSeasonNotification.findMany({
      where: { userId, state: "due" },
      include: { series: { select: { title: true, platformLabel: true } } },
      orderBy: [{ createdAt: "asc" }],
    });
    return due.map((n) => ({
      seriesId: n.seriesId,
      title: n.series.title,
      season: n.season,
      platformLabel: n.series.platformLabel,
    }));
  } catch {
    return [];
  }
}

export async function markNotificationsSeen(
  userId: string,
  items: { seriesId: string; season: number }[],
): Promise<void> {
  await prisma.newSeasonNotification.updateMany({
    where: {
      userId,
      state: "due",
      OR: items.map((i) => ({ seriesId: i.seriesId, season: i.season })),
    },
    data: { state: "seen", seenAt: new Date() },
  });
}

/**
 * Send one batched push per user with due, unseen, not-yet-pushed
 * notifications. Called after a catalog refresh and by the daily
 * Vercel cron. No-op (counts only) when VAPID env is unset.
 */
export async function sendDuePushes(): Promise<{
  users: number; sent: number; pushConfigured: boolean;
}> {
  const configured = pushConfigured();
  let users = 0;
  let sent = 0;
  try {
    const rated = await prisma.review.findMany({
      where: { rating: { gte: NEW_SEASON_MIN_RATING } },
      select: { userId: true },
      distinct: ["userId"],
    });
    if (configured) {
      webpush.setVapidDetails(
        process.env.VAPID_SUBJECT || "https://trackflix-ebon.vercel.app",
        process.env.VAPID_PUBLIC_KEY as string,
        process.env.VAPID_PRIVATE_KEY as string,
      );
    }
    for (const { userId } of rated) {
      const due = await syncNotificationsForUser(userId);
      if (!due.length) continue;
      users++;
      if (!configured) continue;
      const unpushed = await prisma.newSeasonNotification.findMany({
        where: { userId, state: "due", pushedAt: null },
        select: { seriesId: true, season: true },
      });
      if (!unpushed.length) continue;
      const subs = await prisma.pushSubscription.findMany({ where: { userId } });
      if (!subs.length) continue;
      const fresh = due.filter((d) =>
        unpushed.some((u) => u.seriesId === d.seriesId && u.season === d.season),
      );
      const payload = JSON.stringify({
        title:
          fresh.length === 1
            ? `New season out: ${fresh[0].title}`
            : `${fresh.length} new seasons out`,
        body: fresh
          .map((d) => `${d.title} Season ${d.season} · ${d.platformLabel}`)
          .join("\n"),
        count: due.length,
        url: "/",
      });
      let delivered = false;
      for (const sub of subs) {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            payload,
          );
          delivered = true;
          sent++;
        } catch (e) {
          const status = (e as { statusCode?: number })?.statusCode;
          if (status === 404 || status === 410) {
            await prisma.pushSubscription
              .delete({ where: { endpoint: sub.endpoint } })
              .catch(() => {});
          }
        }
      }
      if (delivered) {
        await prisma.newSeasonNotification.updateMany({
          where: {
            userId,
            state: "due",
            pushedAt: null,
            OR: unpushed.map((u) => ({ seriesId: u.seriesId, season: u.season })),
          },
          data: { pushedAt: new Date() },
        });
      }
    }
  } catch {
    // Tables not migrated yet / push service down: popup+badge fallback.
  }
  return { users, sent, pushConfigured: configured };
}
