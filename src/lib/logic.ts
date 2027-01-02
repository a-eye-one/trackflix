export type Platform = "netflix" | "prime" | "max" | "apple" | "disney" | "starz";
export type Status = "watching" | "watched" | "disliked" | null;
export type ListKey = "toWatch" | "all" | "watching" | "watched" | "disliked";

export interface SeriesItem {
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
  status: Status;
  watchedThroughSeason: number | null;
  review: { rating: number | null; comment: string } | null;
  rtScore: number | null;
  metacriticScore: number | null;
  imdbScore: number | null;
  trackflixAverage: number | null;
  trackflixReviewCount: number;
}

/** Current badge year in America/New_York (rolls over automatically). */
export function currentBadgeYear(now: Date = new Date()): number {
  return Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      year: "numeric",
    }).format(now),
  );
}

/** newSeason means "new season in the stored badge year". Once the
 *  calendar rolls past it, the badge hides until a refresh re-flags
 *  titles for the new year — it never relabels last year's badge. */
export function effectiveNewSeason(
  newSeason: boolean,
  storedBadgeYear: number | null | undefined,
  now: Date = new Date(),
): boolean {
  return newSeason && storedBadgeYear === currentBadgeYear(now);
}

export const PLATFORMS: { key: string; label: string }[] = [
  { key: "all", label: "All" },
  { key: "netflix", label: "Netflix" },
  { key: "prime", label: "Prime" },
  { key: "max", label: "Max" },
  { key: "apple", label: "Apple" },
  { key: "disney", label: "Disney+" },
  { key: "starz", label: "Starz" },
];

export const LISTS: { key: ListKey; label: string }[] = [
  { key: "toWatch", label: "To Watch" },
  { key: "all", label: "All" },
  { key: "watching", label: "Watching" },
  { key: "watched", label: "Watched" },
  { key: "disliked", label: "Didn't Like" },
];

/**
 * Seasons still unwatched for this user (partial progress counts).
 * A Watched mark with no season progress means "watched it all"
 * (the original Space's legacy data relies on this: 58 in To Watch).
 */
export function seasonsRemaining(s: SeriesItem): number {
  if (s.watchedThroughSeason === null) {
    return s.status === "watched" ? 0 : s.seasonCount;
  }
  return Math.max(0, s.seasonCount - s.watchedThroughSeason);
}

/**
 * To Watch = unwatched seasons remaining and not Watching. Partial
 * progress (watched through S2 of 5, status watched) stays in To Watch
 * until every season is accounted for. "Nope" marks a series disliked:
 * it leaves To Watch and lives in the Didn't Like tab (still in All).
 */
export function inList(s: SeriesItem, list: ListKey): boolean {
  switch (list) {
    case "all":
      return true;
    case "watching":
      return s.status === "watching";
    case "watched":
      // >=1 season watched appears in Watched regardless of status
      // (e.g. Stop Watching clears status but keeps season progress,
      // which otherwise leaves a fully-watched series only in All) —
      // except disliked, which lives in Didn't Like.
      return (
        s.status !== "disliked" &&
        (s.status === "watched" || (s.watchedThroughSeason ?? 0) >= 1)
      );
    case "disliked":
      return s.status === "disliked";
    case "toWatch":
      return s.status !== "watching" && s.status !== "disliked" && seasonsRemaining(s) > 0;
  }
}

export function listCounts(series: SeriesItem[]): Record<ListKey, number> {
  const counts = { toWatch: 0, all: 0, watching: 0, watched: 0, disliked: 0 };
  for (const s of series) {
    for (const { key } of LISTS) if (inList(s, key)) counts[key]++;
  }
  return counts;
}

export function matchesSearch(s: SeriesItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    s.title.toLowerCase().includes(q) || s.genre.toLowerCase().includes(q)
  );
}

/** Platform search URL for the "Watch Now" button. */
export function watchUrl(s: Pick<SeriesItem, "platform" | "title">): string {
  const q = encodeURIComponent(s.title);
  switch (s.platform) {
    case "netflix":
      return `https://www.netflix.com/search?q=${q}`;
    case "prime":
      // app.primevideo.com is the host the Prime Video app claims for
      // deep links (www.primevideo.com stays in the browser/PWA webview);
      // on desktop it redirects to the Prime Video web search.
      return `https://app.primevideo.com/search?phrase=${q}`;
    case "max":
      // play.hbomax.com/search drops ?q= on the web and lands on home
      // with an empty search box; carry both spellings so the app/web
      // search picks the title up either way.
      return `https://play.hbomax.com/search?q=${q}&query=${q}`;
    case "apple":
      return `https://tv.apple.com/search?term=${q}`;
    case "disney":
      return `https://www.disneyplus.com/search?q=${q}`;
    case "starz":
      return `https://www.starz.com/us/en/search?q=${q}`;
    default:
      return `https://www.google.com/search?q=${q}+watch`;
  }
}

/**
 * "★ New S3 2027" badge text from a label like "Season 3 · Jan 7, 2027",
 * or null once that season is out (premiere date reached, in
 * America/New_York). Month-only labels hide after that month; year-only
 * labels show through the badge year.
 */
export function newSeasonBadgeText(
  label: string | null,
  badgeYear: number,
  now: Date = new Date(),
): string | null {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
  }).format(now); // YYYY-MM-DD
  const datePart = label?.split("·")[1]?.trim() ?? "";
  const months: Record<string, string> = {
    Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06",
    Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12",
  };
  const full = datePart.match(/^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/);
  const monthOnly = datePart.match(/^([A-Z][a-z]{2}) (\d{4})$/);
  if (full && months[full[1]]) {
    const premiere = `${full[3]}-${months[full[1]]}-${full[2].padStart(2, "0")}`;
    if (today >= premiere) return null;
  } else if (monthOnly && months[monthOnly[1]]) {
    if (today.slice(0, 7) > `${monthOnly[2]}-${months[monthOnly[1]]}`) return null;
  }
  const season = label?.match(/Season (\d+)/)?.[1];
  return season ? `★ New S${season} ${badgeYear}` : `★ New ${badgeYear}`;
}

/**
 * Status badge shown on the card, or null.
 * Fully watched: green "✓ WATCHED" badge (season pills show progress).
 * Otherwise a gold "★ New Sx <badgeYear>" while that season is upcoming.
 */
export function statusBadge(
  s: SeriesItem,
  badgeYear: number,
  now: Date = new Date(),
): { text: string; kind: "progress" | "new" } | null {
  if (s.status === "watched" && seasonsRemaining(s) === 0) {
    return { text: "✓ WATCHED", kind: "progress" };
  }
  if (s.newSeason) {
    const text = newSeasonBadgeText(s.newSeasonLabel, badgeYear, now);
    if (text) return { text, kind: "new" };
  }
  return null;
}

/* ---------- pull-to-refresh gesture (standalone PWA) ---------- */
export const PTR_THRESHOLD = 110; // raw px: pull low enough, release earlier cancels
export const PTR_MAX_VISUAL = 110; // cap on shell translation

/** Visual pull distance with resistance, 0 when not pulling down. */
export function ptrVisualPull(dy: number): number {
  if (dy <= 0) return 0;
  return Math.min(PTR_MAX_VISUAL, dy * 0.6);
}

/**
 * Gesture intent from a drag delta:
 * - "horizontal": card swipe wins, PTR cancels
 * - "pull": vertical downward intent, PTR activates
 * - "pending": not enough movement yet
 */
export function ptrIntent(dx: number, dy: number): "horizontal" | "pull" | "pending" {
  if (Math.abs(dx) > 10 && Math.abs(dx) >= Math.abs(dy)) return "horizontal";
  if (dy > 8 && dy > Math.abs(dx)) return "pull";
  return "pending";
}

/** Release past threshold (and not cancelled) triggers refresh. */
export function ptrShouldRefresh(active: boolean, dy: number, cancelled: boolean): boolean {
  return !cancelled && active && dy >= PTR_THRESHOLD;
}

/** True when a pull-refresh fetched a different deployed build than the
 *  one running, so the app should reload itself to the latest version.
 *  Unknown/dev versions never trigger a reload. */
export function isNewerAppVersion(current: string | null | undefined, fetched: string | null | undefined): boolean {
  return Boolean(current && fetched && current !== "dev" && fetched !== "dev" && current !== fetched);
}

/** 0..1 progress toward threshold, for the Safari-style spinner spokes. */
export function ptrProgress(dy: number): number {
  return Math.min(1, Math.max(0, dy / PTR_THRESHOLD));
}

/* ---------- new-season notifications ---------- */

export interface NewSeasonInfo {
  season: number;
  /** Premiere year from the label, or null if the label has none. */
  year: number | null;
  /** True once the season is out, as far as the label can tell:
   *  exact date reached (America/New_York), month-only label's month
   *  fully passed, or year-only label's year fully passed. A year-only
   *  label in its own year is NOT out yet — the catalog refresh /
   *  seasonCount bump is what marks those due (see notifications.ts). */
  out: boolean;
}

export function newSeasonInfo(
  label: string | null,
  now: Date = new Date(),
): NewSeasonInfo | null {
  const season = label?.match(/Season (\d+)/)?.[1];
  if (!season) return null;
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
  }).format(now); // YYYY-MM-DD
  const datePart = label?.split("·")[1]?.trim() ?? "";
  const months: Record<string, string> = {
    Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06",
    Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12",
  };
  const full = datePart.match(/^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/);
  const monthOnly = datePart.match(/^([A-Z][a-z]{2}) (\d{4})$/);
  const yearOnly = datePart.match(/^(\d{4})$/);
  if (full && months[full[1]]) {
    const premiere = `${full[3]}-${months[full[1]]}-${full[2].padStart(2, "0")}`;
    return { season: Number(season), year: Number(full[3]), out: today >= premiere };
  }
  if (monthOnly && months[monthOnly[1]]) {
    return {
      season: Number(season),
      year: Number(monthOnly[2]),
      out: today.slice(0, 7) > `${monthOnly[2]}-${months[monthOnly[1]]}`,
    };
  }
  if (yearOnly) {
    return {
      season: Number(season),
      year: Number(yearOnly[1]),
      out: Number(today.slice(0, 4)) > Number(yearOnly[1]),
    };
  }
  return { season: Number(season), year: null, out: false };
}

/** Daniel's rule: notify only for shows the user rated 7 or higher. */
export const NEW_SEASON_MIN_RATING = 7;

/**
 * Native-app deep link for the Watch button on phones/tablets.
 * Plain https search URLs stay inside the installed PWA's webview on
 * iOS (target=_blank included) and never hand off to the streaming
 * app, so on mobile we try the app's own scheme first and fall back
 * to watchUrl() if the app does not take over. Schemes are the ones
 * the apps register (nflx/aiv/disneyplus). HBO Max must NOT use a
 * custom scheme: hbomax:// is not registered by the current app
 * (com.wbd.stream), so iOS shows "Safari cannot open the page".
 * Instead play.hbomax.com claims /search as a universal link in its
 * apple-app-site-association, so the https search URL opens the app
 * when installed and the web search when it is not — no error either
 * way. Apple TV likewise honors its https universal link, and Starz
 * has no documented scheme, so all three keep the https search URL.
 * Universal links only fire on a real anchor tap, not on
 * window.location assignment, so the caller must let the anchor's
 * default navigation happen for these (see openWatch).
 */
export function watchAppUrl(s: Pick<SeriesItem, "platform" | "title">): string {
  const q = encodeURIComponent(s.title);
  switch (s.platform) {
    case "netflix":
      return `nflx://www.netflix.com/search?q=${q}`;
    case "prime":
      return `aiv://aiv/search?phrase=${q}`;
    case "disney":
      return `disneyplus://search?q=${q}`;
    default:
      return watchUrl(s);
  }
}
