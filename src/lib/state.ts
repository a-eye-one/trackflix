import { prisma } from "@/lib/db";
import { currentBadgeYear, effectiveNewSeason, type SeriesItem, type Status } from "@/lib/logic";
import { DEFAULT_SETTINGS, type CatalogSettings } from "@/lib/catalog-settings";
import {
  pushConfigured,
  syncNotificationsForUser,
  vapidPublicKey,
  type DueNotification,
} from "@/lib/notifications";

/** Deployed build id (git SHA on Vercel/Render), for pull-refresh update checks. */
export function appVersion(): string {
  return process.env.VERCEL_GIT_COMMIT_SHA || process.env.RENDER_GIT_COMMIT || "dev";
}

export interface TrackflixState {
  appVersion: string;
  series: SeriesItem[];
  badgeYear: number;
  lastRefreshedAt: string | null;
  isAdmin: boolean;
  criteria: CatalogSettings;
  user: { email: string; name: string | null; image: string | null };
  /** Due, unseen new-season notifications (rated >= 7, season out). */
  notifications: DueNotification[];
  pushConfigured: boolean;
  vapidPublicKey: string | null;
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const admins = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(email.toLowerCase());
}

/** Full state for one user: shared catalog + ONLY that user's marks/reviews. */
export async function getStateForUser(userId: string): Promise<TrackflixState> {
  const [user, catalog, marks, reviews, meta, settings, ratingAgg] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId } }),
    prisma.series.findMany({ orderBy: [{ sortOrder: "asc" }, { title: "asc" }] }),
    prisma.userSeries.findMany({ where: { userId } }),
    prisma.review.findMany({ where: { userId } }),
    prisma.catalogMeta.findUnique({ where: { id: 1 } }),
    prisma.catalogSettings.findUnique({ where: { id: 1 } }).catch(() => null),
    // Trackflix average across ALL users, aggregate only — no identities.
    prisma.review.groupBy({
      by: ["seriesId"],
      where: { rating: { not: null } },
      _avg: { rating: true },
      _count: { rating: true },
    }),
  ]);

  interface MarkRow {
    seriesId: string;
    status: string | null;
    watchedThroughSeason: number | null;
  }
  interface ReviewRow {
    seriesId: string;
    rating: number | null;
    comment: string;
  }
  interface SeriesRow {
    id: string;
    title: string;
    platform: string;
    platformLabel: string;
    genre: string;
    years: string;
    seasonCount: number;
    seasonsLabel: string;
    why: string;
    newSeason: boolean;
    newSeasonLabel: string | null;
    rtScore: number | null;
    metacriticScore: number | null;
    imdbScore: number | null;
  }
  const markBySeries = new Map<string, MarkRow>(
    marks.map((m: MarkRow) => [m.seriesId, m]),
  );
  const reviewBySeries = new Map<string, ReviewRow>(
    reviews.map((r: ReviewRow) => [r.seriesId, r]),
  );
  const aggBySeries = new Map(
    ratingAgg.map((a) => [
      a.seriesId,
      {
        average:
          a._avg.rating === null
            ? null
            : Math.round(a._avg.rating * 10) / 10,
        count: a._count.rating,
      },
    ]),
  );

  const notifications = await syncNotificationsForUser(userId);
  return {
    appVersion: appVersion(),
    notifications,
    pushConfigured: pushConfigured(),
    vapidPublicKey: vapidPublicKey(),
    badgeYear: currentBadgeYear(),
    lastRefreshedAt: meta?.lastRefreshedAt?.toISOString() ?? null,
    isAdmin: isAdminEmail(user.email),
    criteria: settings
      ? { ...settings, updatedAt: settings.updatedAt.toISOString() }
      : DEFAULT_SETTINGS,
    user: { email: user.email, name: user.name, image: user.image },
    series: catalog.map((s: SeriesRow) => {
      const mark = markBySeries.get(s.id);
      const review = reviewBySeries.get(s.id);
      return {
        id: s.id,
        title: s.title,
        platform: s.platform,
        platformLabel: s.platformLabel,
        genre: s.genre,
        years: s.years,
        seasonCount: s.seasonCount,
        seasonsLabel: s.seasonsLabel,
        why: s.why,
        newSeason: effectiveNewSeason(s.newSeason, meta?.badgeYear),
        newSeasonLabel: s.newSeasonLabel,
        status: (mark?.status as Status) ?? null,
        watchedThroughSeason: mark?.watchedThroughSeason ?? null,
        review: review
          ? { rating: review.rating, comment: review.comment }
          : null,
        rtScore: s.rtScore ?? null,
        metacriticScore: s.metacriticScore ?? null,
        imdbScore: s.imdbScore ?? null,
        trackflixAverage: aggBySeries.get(s.id)?.average ?? null,
        trackflixReviewCount: aggBySeries.get(s.id)?.count ?? 0,
      };
    }),
  };
}
