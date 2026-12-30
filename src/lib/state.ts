import { prisma } from "@/lib/db";
import type { SeriesItem, Status } from "@/lib/logic";
import { DEFAULT_SETTINGS, type CatalogSettings } from "@/lib/catalog-settings";

export interface TrackflixState {
  series: SeriesItem[];
  badgeYear: number;
  lastRefreshedAt: string | null;
  isAdmin: boolean;
  criteria: CatalogSettings;
  user: { email: string; name: string | null; image: string | null };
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
  const [user, catalog, marks, reviews, meta, settings] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId } }),
    prisma.series.findMany({ orderBy: [{ sortOrder: "asc" }, { title: "asc" }] }),
    prisma.userSeries.findMany({ where: { userId } }),
    prisma.review.findMany({ where: { userId } }),
    prisma.catalogMeta.findUnique({ where: { id: 1 } }),
    prisma.catalogSettings.findUnique({ where: { id: 1 } }).catch(() => null),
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
  }
  const markBySeries = new Map<string, MarkRow>(
    marks.map((m: MarkRow) => [m.seriesId, m]),
  );
  const reviewBySeries = new Map<string, ReviewRow>(
    reviews.map((r: ReviewRow) => [r.seriesId, r]),
  );

  return {
    badgeYear: meta?.badgeYear ?? new Date().getFullYear(),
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
        newSeason: s.newSeason,
        newSeasonLabel: s.newSeasonLabel,
        status: (mark?.status as Status) ?? null,
        watchedThroughSeason: mark?.watchedThroughSeason ?? null,
        review: review
          ? { rating: review.rating, comment: review.comment }
          : null,
      };
    }),
  };
}
