import { describe, expect, it } from "vitest";
import {
  inList,
  listCounts,
  matchesSearch,
  statusBadge,
  watchAppUrl,
  watchUrl,
  type SeriesItem,
} from "../src/lib/logic";
import catalog from "../prisma/catalog.json";
import legacy from "../prisma/legacy-state.json";

function item(partial: Partial<SeriesItem>): SeriesItem {
  return {
    id: "x",
    title: "X",
    platform: "netflix",
    platformLabel: "Netflix",
    genre: "Drama",
    years: "2020–",
    seasonCount: 3,
    seasonsLabel: "3 seasons",
    why: "",
    newSeason: false,
    newSeasonLabel: null,
    status: null,
    watchedThroughSeason: null,
    review: null,
    rtScore: null,
    metacriticScore: null,
    imdbScore: null,
    trackflixAverage: null,
    trackflixReviewCount: 0,
    ...partial,
  };
}

describe("catalog seed", () => {
  it("has exactly 85 unique series, 52 new in 2026", () => {
    expect(catalog.series).toHaveLength(85);
    expect(new Set(catalog.series.map((s) => s.id)).size).toBe(85);
    expect(catalog.series.filter((s) => s.newSeason2026)).toHaveLength(52);
  });

  it("covers all six platforms", () => {
    expect(new Set(catalog.series.map((s) => s.platform))).toEqual(
      new Set(["netflix", "prime", "max", "apple", "disney", "starz"]),
    );
  });
});

describe("legacy state", () => {
  it("matches the original Space counts", () => {
    expect(legacy.watchedIds).toHaveLength(34);
    expect(legacy.watchingIds).toHaveLength(3);
    expect(legacy.dislikedIds).toHaveLength(2);
    expect(Object.keys(legacy.reviews)).toHaveLength(28);
  });
});

describe("list semantics", () => {
  it("new user: everything is To Watch", () => {
    const all = catalog.series.map((s) =>
      item({ id: s.id, seasonCount: s.seasonCount }),
    );
    expect(listCounts(all)).toEqual({
      toWatch: 85,
      all: 85,
      watching: 0,
      watched: 0,
      disliked: 0,
    });
  });

  it("partial progress stays in To Watch", () => {
    const s = item({ status: "watched", watchedThroughSeason: 2, seasonCount: 5 });
    expect(inList(s, "toWatch")).toBe(true);
    expect(inList(s, "watched")).toBe(true);
  });

  it("watching with a season watched is in both Watching and Watched", () => {
    const s = item({ status: "watching", watchedThroughSeason: 1, seasonCount: 3 });
    expect(inList(s, "watching")).toBe(true);
    expect(inList(s, "watched")).toBe(true);
    expect(inList(s, "toWatch")).toBe(false);
    expect(listCounts([s])).toEqual({ toWatch: 0, all: 1, watching: 1, watched: 1, disliked: 0 });
    const none = item({ status: "watching", watchedThroughSeason: null });
    expect(inList(none, "watched")).toBe(false);
    const zero = item({ status: "watching", watchedThroughSeason: 0 });
    expect(inList(zero, "watched")).toBe(false);
  });

  it("season progress with no status is in Watched (Foundation case)", () => {
    // Watched all 3 seasons, not Watching (status cleared): was only
    // in All — To Watch excludes it (no seasons remaining) and Watched
    // required a status. Season progress alone now puts it in Watched.
    const s = item({ status: null, watchedThroughSeason: 3, seasonCount: 3 });
    expect(inList(s, "watched")).toBe(true);
    expect(inList(s, "watching")).toBe(false);
    expect(inList(s, "toWatch")).toBe(false);
    expect(inList(s, "all")).toBe(true);
    // Partial progress with no status: Watched and To Watch.
    const partial = item({ status: null, watchedThroughSeason: 1, seasonCount: 3 });
    expect(inList(partial, "watched")).toBe(true);
    expect(inList(partial, "toWatch")).toBe(true);
    // Disliked stays out of Watched even with season progress.
    const disliked = item({ status: "disliked", watchedThroughSeason: 3, seasonCount: 3 });
    expect(inList(disliked, "watched")).toBe(false);
    expect(inList(disliked, "disliked")).toBe(true);
    // No progress, no status: not Watched.
    expect(inList(item({ status: null, watchedThroughSeason: null }), "watched")).toBe(false);
    expect(inList(item({ status: null, watchedThroughSeason: 0 }), "watched")).toBe(false);
  });

  it("fully watched leaves To Watch", () => {
    const s = item({ status: "watched", watchedThroughSeason: 3, seasonCount: 3 });
    expect(inList(s, "toWatch")).toBe(false);
  });

  it("watching and Nope/disliked are excluded from To Watch", () => {
    expect(inList(item({ status: "watching" }), "toWatch")).toBe(false);
    // Nope -> Didn't Like tab, out of To Watch, still in All.
    expect(inList(item({ status: "disliked" }), "toWatch")).toBe(false);
    expect(inList(item({ status: "disliked" }), "disliked")).toBe(true);
    expect(inList(item({ status: "disliked" }), "all")).toBe(true);
    expect(inList(item({ status: "watched" }), "disliked")).toBe(false);
  });

  it("legacy user gets 58 To Watch, 2 Didn't Like", () => {
    const status = new Map<string, SeriesItem["status"]>();
    legacy.watchedIds.forEach((id) => status.set(id, "watched"));
    legacy.watchingIds.forEach((id) => status.set(id, "watching"));
    legacy.dislikedIds.forEach((id) => status.set(id, "disliked"));
    const through = legacy.watchedThroughSeason as Record<string, number>;
    const all = catalog.series.map((s) =>
      item({
        id: s.id,
        seasonCount: s.seasonCount,
        status: status.get(s.id) ?? null,
        watchedThroughSeason: through[s.id] ?? null,
      }),
    );
    expect(listCounts(all)).toEqual({
      toWatch: 58,
      all: 85,
      watching: 3,
      watched: 36, // 34 watched + 2 watching with >=1 season watched
      disliked: 2,
    });
  });
});

describe("badges, search, watch urls", () => {
  it("no watched-through badge; new badge shows instead", () => {
    const s = item({ watchedThroughSeason: 2, seasonCount: 5, newSeason: true });
    expect(statusBadge(s, 2026)).toEqual({
      text: "★ New 2026",
      kind: "new",
    });
    expect(statusBadge(item({ watchedThroughSeason: 2, seasonCount: 5 }), 2026)).toBeNull();
  });

  it("fully watched badge (no Watched button anymore)", () => {
    expect(statusBadge(item({ status: "watched" }), 2026)?.text).toBe("✓ WATCHED");
    expect(
      statusBadge(item({ status: "watched", watchedThroughSeason: 3 }), 2026)?.text,
    ).toBe("✓ WATCHED");
  });

  it("new badge", () => {
    expect(
      statusBadge(
        item({ newSeason: true, newSeasonLabel: "Season 3 · Jan 7, 2027" }),
        2027,
        new Date("2027-01-01T12:00:00Z"),
      )?.text,
    ).toBe("★ New S3 2027");
    // hidden once the season is out
    expect(
      statusBadge(
        item({ newSeason: true, newSeasonLabel: "Season 3 · Jan 7, 2027" }),
        2027,
        new Date("2027-01-07T12:00:00Z"),
      ),
    ).toBeNull();
    expect(
      statusBadge(
        item({ newSeason: true, newSeasonLabel: "Season 3 · 2027" }),
        2027,
        new Date("2027-06-01T12:00:00Z"),
      )?.text,
    ).toBe("★ New S3 2027");
    expect(statusBadge(item({}), 2026)).toBeNull();
  });

  it("search matches title or genre", () => {
    const s = item({ title: "Severance", genre: "Sci-fi thriller" });
    expect(matchesSearch(s, "sever")).toBe(true);
    expect(matchesSearch(s, "sci-fi")).toBe(true);
    expect(matchesSearch(s, "comedy")).toBe(false);
    expect(matchesSearch(s, "  ")).toBe(true);
  });

  it("watch urls for all platforms", () => {
    for (const platform of ["netflix", "prime", "max", "apple", "disney", "starz"]) {
      const url = watchUrl({ platform, title: "The Pitt" });
      expect(url).toContain("The%20Pitt");
      expect(url.startsWith("https://")).toBe(true);
    }
    // Prime opens Prime Video search, never Amazon shopping.
    // Prime uses the app-claimed host, never Amazon shopping.
    expect(watchUrl({ platform: "prime", title: "The Pitt" })).toBe(
      "https://app.primevideo.com/search?phrase=The%20Pitt",
    );
    expect(watchUrl({ platform: "max", title: "The Pitt" })).toBe(
      "https://play.hbomax.com/search?q=The%20Pitt&query=The%20Pitt",
    );
  });

  it("mobile watch deep links open the streaming app search", () => {
    expect(watchAppUrl({ platform: "prime", title: "The Pitt" })).toBe(
      "aiv://aiv/search?phrase=The%20Pitt",
    );
    // HBO Max: no custom scheme (hbomax:// is unregistered in the
    // current app and Safari errors); the https play.hbomax.com
    // /search universal link opens the app, web search if missing.
    expect(watchAppUrl({ platform: "max", title: "The Pitt" })).toBe(
      "https://play.hbomax.com/search?q=The%20Pitt&query=The%20Pitt",
    );
    expect(watchAppUrl({ platform: "netflix", title: "The Pitt" })).toBe(
      "nflx://www.netflix.com/search?q=The%20Pitt",
    );
    expect(watchAppUrl({ platform: "disney", title: "The Pitt" })).toBe(
      "disneyplus://search?q=The%20Pitt",
    );
    // Apple/Starz keep the https search (universal link / no scheme).
    for (const platform of ["apple", "starz"]) {
      expect(watchAppUrl({ platform, title: "The Pitt" })).toBe(
        watchUrl({ platform, title: "The Pitt" }),
      );
    }
  });
});

import { PTR_THRESHOLD, ptrIntent, ptrProgress, ptrShouldRefresh, ptrVisualPull } from "../src/lib/logic";

describe("pull-to-refresh gesture", () => {
  it("vertical pull on the card activates, horizontal swipe wins", () => {
    expect(ptrIntent(2, 30)).toBe("pull");
    expect(ptrIntent(40, 12)).toBe("horizontal");
    expect(ptrIntent(-40, 30)).toBe("horizontal");
    expect(ptrIntent(3, 4)).toBe("pending");
    expect(ptrIntent(0, -30)).toBe("pending");
  });
  it("threshold is reachable and release triggers only past it", () => {
    expect(ptrShouldRefresh(true, PTR_THRESHOLD, false)).toBe(true);
    expect(ptrShouldRefresh(true, PTR_THRESHOLD - 1, false)).toBe(false);
    expect(PTR_THRESHOLD).toBe(110);
    expect(ptrShouldRefresh(true, 80, false)).toBe(false); // short pull cancels
    expect(ptrShouldRefresh(false, 200, false)).toBe(false);
    expect(ptrShouldRefresh(true, 200, true)).toBe(false);
  });
  it("visual pull has resistance and a cap", () => {
    expect(ptrVisualPull(0)).toBe(0);
    expect(ptrVisualPull(-20)).toBe(0);
    expect(ptrVisualPull(50)).toBe(30);
    expect(ptrVisualPull(1000)).toBe(110);
  });
  it("progress is proportional for the spinner", () => {
    expect(ptrProgress(0)).toBe(0);
    expect(ptrProgress(PTR_THRESHOLD / 2)).toBe(0.5);
    expect(ptrProgress(PTR_THRESHOLD * 2)).toBe(1);
  });
});

import { isCatalogAdmin, MIN_CATALOG_TOKEN_LENGTH } from "../src/lib/admin-auth";

describe("catalog admin auth", () => {
  const token = "t".repeat(MIN_CATALOG_TOKEN_LENGTH);
  it("accepts correct bearer token", () => {
    expect(isCatalogAdmin({ authorization: `Bearer ${token}`, catalogToken: token })).toBe(true);
  });
  it("rejects wrong / missing token and fails closed when env unset or short", () => {
    expect(isCatalogAdmin({ authorization: `Bearer ${"x".repeat(40)}`, catalogToken: token })).toBe(false);
    expect(isCatalogAdmin({ authorization: `Bearer ${token}` })).toBe(false);
    expect(isCatalogAdmin({ authorization: "Bearer short", catalogToken: "short" })).toBe(false);
    expect(isCatalogAdmin({})).toBe(false);
  });
  it("accepts admin email case-insensitively, rejects others", () => {
    expect(isCatalogAdmin({ email: "A@Example.com", adminEmails: "b@example.com, a@example.com" })).toBe(true);
    expect(isCatalogAdmin({ email: "c@example.com", adminEmails: "a@example.com" })).toBe(false);
    expect(isCatalogAdmin({ email: "a@example.com", adminEmails: "" })).toBe(false);
  });
});

import { validateSettings, criteriaText, DEFAULT_SETTINGS } from "../src/lib/catalog-settings";
describe("catalog settings",()=>{
  it("accepts defaults and describes criteria",()=>{
    const r=validateSettings(DEFAULT_SETTINGS); expect(r.ok).toBe(true);
    expect(criteriaText(DEFAULT_SETTINGS)).toContain("Rotten Tomatoes >= 85%");
    expect(criteriaText(DEFAULT_SETTINGS)).toContain("at least 2 of");
  });
  it("rejects out-of-range and empty services",()=>{
    expect(validateSettings({...DEFAULT_SETTINGS,minImdb:11}).ok).toBe(false);
    expect(validateSettings({...DEFAULT_SETTINGS,requireSignals:5}).ok).toBe(false);
    expect(validateSettings({...DEFAULT_SETTINGS,enabledServices:[]}).ok).toBe(false);
    expect(validateSettings({...DEFAULT_SETTINGS,enabledServices:["hulu"]}).ok).toBe(false);
    expect(validateSettings({...DEFAULT_SETTINGS,minYear:null}).ok).toBe(true);
  });
});

import { normalizeTheme, resolveTheme, DEFAULT_THEME } from "../src/lib/theme";
describe("theme", () => {
  it("defaults to auto and resolves against system", () => {
    expect(DEFAULT_THEME).toBe("auto");
    expect(normalizeTheme(undefined)).toBe("auto");
    expect(normalizeTheme("bogus")).toBe("auto");
    expect(resolveTheme("auto", true)).toBe("dark");
    expect(resolveTheme("auto", false)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
  });
});

import { currentBadgeYear, effectiveNewSeason } from "../src/lib/logic";
describe("badge year rollover", () => {
  it("uses America/New_York year", () => {
    // 2027-01-01T04:30Z is still 2026 in New York
    expect(currentBadgeYear(new Date("2027-01-01T04:30:00Z"))).toBe(2026);
    expect(currentBadgeYear(new Date("2027-01-01T05:30:00Z"))).toBe(2027);
  });
  it("hides stale-year new-season badges, shows current-year", () => {
    const jan2027 = new Date("2027-06-01T12:00:00Z");
    expect(effectiveNewSeason(true, 2026, jan2027)).toBe(false);
    expect(effectiveNewSeason(true, 2027, jan2027)).toBe(true);
    expect(effectiveNewSeason(false, 2027, jan2027)).toBe(false);
    expect(effectiveNewSeason(true, null, jan2027)).toBe(false);
  });
});

import { newSeasonInfo } from "../src/lib/logic";
describe("new-season notification trigger", () => {
  it("exact premiere date: upcoming before, out on/after (NY)", () => {
    const label = "Season 3 · Jan 7, 2027";
    expect(newSeasonInfo(label, new Date("2027-01-06T12:00:00Z"))).toEqual({ season: 3, year: 2027, out: false });
    expect(newSeasonInfo(label, new Date("2027-01-07T12:00:00Z"))?.out).toBe(true);
    expect(newSeasonInfo(label, new Date("2027-02-01T12:00:00Z"))?.out).toBe(true);
  });
  it("month-only: out after that month; year-only: out after that year", () => {
    expect(newSeasonInfo("Season 5 · May 2027", new Date("2027-05-20T12:00:00Z"))?.out).toBe(false);
    expect(newSeasonInfo("Season 5 · May 2027", new Date("2027-06-01T12:00:00Z"))?.out).toBe(true);
    expect(newSeasonInfo("Season 3 · 2027", new Date("2027-12-01T12:00:00Z"))?.out).toBe(false);
    expect(newSeasonInfo("Season 3 · 2027", new Date("2028-01-15T12:00:00Z"))?.out).toBe(true);
  });
  it("no season in label -> null", () => {
    expect(newSeasonInfo(null)).toBeNull();
    expect(newSeasonInfo("Coming soon")).toBeNull();
  });
});

import { isNewerAppVersion } from "../src/lib/logic";
describe("pull-refresh app update", () => {
  it("reloads only on a real version change", () => {
    expect(isNewerAppVersion("abc", "def")).toBe(true);
    expect(isNewerAppVersion("abc", "abc")).toBe(false);
    expect(isNewerAppVersion("dev", "def")).toBe(false);
    expect(isNewerAppVersion("abc", "dev")).toBe(false);
    expect(isNewerAppVersion(null, "def")).toBe(false);
    expect(isNewerAppVersion("abc", undefined)).toBe(false);
  });
});
