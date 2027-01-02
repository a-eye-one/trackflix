"use client";
import InstallBanner from "@/components/InstallBanner";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LISTS,
  PLATFORMS,
  inList,
  listCounts,
  matchesSearch,
  ptrIntent,
  ptrProgress,
  ptrShouldRefresh,
  isNewerAppVersion,
  ptrVisualPull,
  PTR_THRESHOLD,
  newSeasonBadgeText,
  watchAppUrl,
  watchUrl,
  type ListKey,
  type SeriesItem,
} from "@/lib/logic";
import type { TrackflixState } from "@/lib/state";
import Brand from "@/components/Brand";
import {
  applyTheme,
  normalizeTheme,
  THEME_STORAGE_KEY,
  type ThemePref,
} from "@/lib/theme";

async function postJson(url: string, body: unknown): Promise<TrackflixState> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error ?? res.statusText);
  const data = await res.json();
  return (data.state ?? data) as TrackflixState;
}


/* ---------- new-season notifications (popup + badge + push) ---------- */

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function setAppBadgeCount(count: number) {
  const nav = navigator as Navigator & {
    setAppBadge?: (n?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (count > 0) void nav.setAppBadge?.(count);
    else void nav.clearAppBadge?.();
  } catch { /* Badging API unsupported (e.g. desktop Safari) */ }
}

/** Ask permission + subscribe this device. Returns a user-facing note. */
async function enablePushAlerts(vapidPublicKey: string | null): Promise<string> {
  if (!vapidPublicKey) return "Push isn\u2019t set up on the server yet \u2014 you\u2019ll still get the in-app popup.";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    const standalone = window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    return standalone
      ? "Push isn\u2019t supported on this device \u2014 you\u2019ll still get the in-app popup."
      : "Install Trackflix to your home screen first, then turn on notifications from the installed app.";
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "Notifications are off for Trackflix in your browser settings.";
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
  });
  const res = await fetch("/api/notifications/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(sub.toJSON()),
  });
  if (!res.ok) throw new Error("Couldn\u2019t save the subscription \u2014 try again.");
  return "Notifications on for this device.";
}

async function currentPushSubscription(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

/** Unsubscribe this device and remove its stored subscription. */
async function disablePushAlerts(): Promise<string> {
  const sub = await currentPushSubscription();
  if (sub) {
    await fetch("/api/notifications/subscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    }).catch(() => {});
    await sub.unsubscribe();
  }
  return "Notifications off for this device.";
}

function Stars({ rating }: { rating: number }) {
  return (
    <span className="stars" aria-label={`${rating} out of 10`}>
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className={i < Math.round(rating) ? "" : "off"}>★</span>
      ))}
    </span>
  );
}

function EyeIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}
function StarIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" fill="currentColor" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

/** Popup with every rating: mine, RT / Metacritic / IMDb, Trackflix average. */
function RatingsModal({ series, onClose, onReview }: { series: SeriesItem; onClose: () => void; onReview: (s: SeriesItem) => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const platformRows: { label: string; value: string }[] = [
    { label: "Rotten Tomatoes", value: series.rtScore !== null ? `${series.rtScore}%` : "—" },
    { label: "Metacritic", value: series.metacriticScore !== null ? `${series.metacriticScore}/100` : "—" },
    { label: "IMDb", value: series.imdbScore !== null ? `${series.imdbScore.toFixed(1)}/10` : "—" },
  ];
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal ratings-modal" role="dialog" aria-modal="true"
        aria-label={`Ratings for ${series.title}`} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="ratings-close-x" aria-label="Close ratings" onClick={onClose}>×</button>
        <h3>{series.title}</h3>
        <p className="sub">All ratings</p>
        <div className="ratings-rows">
          <div className="ratings-row">
            <span>Your rating</span>
            {series.review?.rating != null
              ? <strong>{series.review.rating}/10</strong>
              : <strong>Not rated yet</strong>}
          </div>
          {series.review?.comment && <p className="ratings-comment">“{series.review.comment}”</p>}
          {platformRows.map((r) => (
            <div className="ratings-row" key={r.label}>
              <span>{r.label}</span>
              <strong>{r.value}</strong>
            </div>
          ))}
          <div className="ratings-row trackflix-avg">
            <span>Trackflix average</span>
            {series.trackflixAverage !== null ? (
              <strong>
                {series.trackflixAverage.toFixed(1)}/10 · {series.trackflixReviewCount}{" "}
                {series.trackflixReviewCount === 1 ? "rating" : "ratings"}
              </strong>
            ) : <strong>No ratings yet</strong>}
          </div>
        </div>
        <div className="ratings-actions">
          <button type="button" className="about-close ratings-close ratings-review" onClick={() => onReview(series)}><span className="ratings-review-star" aria-hidden>★</span> {series.review?.rating ? `Edit review · ${series.review.rating}/10` : "Review"}</button>
          <button type="button" className="about-close ratings-close" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

/** iOS/Safari-style activity indicator: 12 grey spokes. During a pull
 *  the spokes light up proportionally to progress; while refreshing
 *  the whole wheel rotates in steps, like Safari's. */
function PtrSpinner({ progress, spinning }: { progress: number; spinning: boolean }) {
  return (
    <svg
      className={`ptr-spinner${spinning ? " spinning" : ""}`}
      viewBox="0 0 24 24"
      aria-hidden
      style={spinning ? undefined : { transform: `rotate(${progress * 90}deg)` }}
    >
      {Array.from({ length: 12 }, (_, i) => (
        <line
          key={i}
          x1="12" y1="2.5" x2="12" y2="7"
          transform={`rotate(${i * 30} 12 12)`}
          stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"
          opacity={spinning ? 0.15 + (i / 12) * 0.85 : progress * 12 > i ? 0.9 : 0.18}
        />
      ))}
    </svg>
  );
}

/** Series description: same footprint the line-clamp used to give it,
 *  but a long text scrolls inside its own area instead of being cut
 *  off. Fade edges (only while there is more to scroll that way) and
 *  a thin scrollbar hint that it scrolls. Vertical touch scrolls the
 *  text (touch-action: pan-y in CSS); horizontal drags still reach
 *  the deck swipe handler. */
function WhyText({ text, title, interactive }: { text: string; title: string; interactive: boolean }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [edges, setEdges] = useState({ scrollable: false, atTop: true, atBottom: true });
  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const scrollable = el.scrollHeight > el.clientHeight + 1;
    const next = {
      scrollable,
      atTop: el.scrollTop <= 2,
      atBottom: el.scrollTop >= el.scrollHeight - el.clientHeight - 2,
    };
    setEdges((prev) =>
      prev.scrollable === next.scrollable && prev.atTop === next.atTop && prev.atBottom === next.atBottom
        ? prev
        : next,
    );
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollTop = 0; // a new series starts at the top of its description
    update();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [text, update]);
  const className = [
    "why",
    edges.scrollable ? "is-scrollable" : "",
    edges.scrollable && !edges.atTop ? "fade-top" : "",
    edges.scrollable && !edges.atBottom ? "fade-bottom" : "",
  ].filter(Boolean).join(" ");
  return (
    <p
      ref={ref}
      className={className}
      tabIndex={interactive ? 0 : -1}
      role="region"
      aria-label={`Description of ${title}`}
      onScroll={update}
    >
      {text}
    </p>
  );
}

const LIST_ICONS: Record<ListKey, React.ReactNode> = {
  toWatch: (
    <svg viewBox="0 0 24 24" aria-hidden><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.2L5 21V4a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
  ),
  all: (
    <svg viewBox="0 0 24 24" aria-hidden><g fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></g></svg>
  ),
  watching: (
    <svg viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M10 8.5v7l6-3.5z" fill="currentColor" /></svg>
  ),
  watched: (
    <svg viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="m8 12.5 2.7 2.7L16.5 9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
  ),
  disliked: (
    <svg viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="m9 9 6 6M15 9l-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
  ),
};

function SeriesCard({
  series,
  badgeYear,
  interactive,
  onMutate,
  onShowRatings,
  onReview,
}: {
  series: SeriesItem;
  badgeYear: number;
  interactive: boolean;
  onMutate: (url: string, body: unknown) => Promise<void>;
  onShowRatings: (s: SeriesItem) => void;
  onReview: (s: SeriesItem) => void;
}) {
  const through = series.watchedThroughSeason ?? 0;
  const fullyWatched =
    series.status === "watched" && (through === 0 || through >= series.seasonCount);
  const newBadge = series.newSeason
    ? newSeasonBadgeText(series.newSeasonLabel, badgeYear)
    : null;
  const tab = interactive ? undefined : -1; const [pendingSeason, setPendingSeason] = useState<number | null>(null);
  // Watch: desktop opens the platform search in a new tab explicitly
  // (the deck's pointer capture can swallow the anchor's own click, so
  // relying on default navigation made Watch do nothing on web).
  // Phones/tablets try the streaming app's deep link first, copy the
  // title so it can be pasted into the app's search box if the app
  // lands on home, and fall back to the web search if the app does
  // not take over. Platforms whose app link is the https search URL
  // itself (HBO Max/Apple universal links, Starz) must navigate via
  // the anchor's own default action: iOS only honors a universal
  // link on a real tap, and a custom scheme the app does not
  // register (hbomax://) makes Safari show "cannot open the page".
  // With the universal link, an installed app opens to search and a
  // missing app just loads the web search — no error either way.
  function openWatch(e: React.MouseEvent, markWatching: boolean) {
    if (!interactive) { e.preventDefault(); return; }
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const web = watchUrl(series);
    const isMobile =
      /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
      window.matchMedia("(pointer: coarse)").matches;
    if (markWatching) void onMutate("/api/marks", { seriesId: series.id, action: "watchNow" });
    if (!isMobile) {
      e.preventDefault();
      window.open(web, "_blank", "noopener,noreferrer");
      return;
    }
    void navigator.clipboard?.writeText(series.title).catch(() => {});
    const app = watchAppUrl(series);
    if (app === web) {
      // Real anchor tap on the https universal link; drop _blank so
      // iOS hands it to the app instead of a Safari tab.
      e.currentTarget.removeAttribute("target");
      return;
    }
    e.preventDefault();
    const fallback = window.setTimeout(() => {
      if (document.visibilityState === "visible") window.location.href = web;
    }, 1400);
    const cancel = () => window.clearTimeout(fallback);
    document.addEventListener("visibilitychange", cancel, { once: true });
    window.location.href = app;
  }
  return (
    <div className="card-inner">
      <div className="card-top">
        <h2>{series.title}</h2>
        <span className={`badge platform ${series.platform}`}>{series.platformLabel}</span>
      </div>
      {(newBadge || fullyWatched || series.status === "watching" || series.status === "disliked") && (
        <div className="badges">
          {fullyWatched && <span className="badge progress">✓ WATCHED</span>}
          {series.status === "watching" && (
            <span className="badge watching">▶ WATCHING</span>
          )}
          {series.status === "disliked" && (
            <span className="badge disliked">✕ DIDN&rsquo;T LIKE</span>
          )}
          {newBadge && <span className="badge new">{newBadge}</span>}
        </div>
      )}
      <p className="meta">
        {series.genre} · {series.years} · {series.seasonsLabel}
        {newBadge && series.newSeasonLabel && (
          <>
            {" · "}
            <span className="new-season">{series.newSeasonLabel}</span>
          </>
        )}
      </p>
      <WhyText text={series.why} title={series.title} interactive={interactive} />

      <div className="review-strip">
        <div className="review-main">
          {series.review?.rating != null ? (
            <div className="review-strip-row">
              <Stars rating={series.review.rating} />
              <span className="review-score">{series.review.rating}/10</span>
            </div>
          ) : (
            <div className="review-none">Not rated yet</div>
          )}
          <div className="review-label">YOUR REVIEW</div>
          {series.review?.comment && (
            <p className="comment">“{series.review.comment}”</p>
          )}
        </div>
        <div className="review-icons">
          <button type="button" className="ratings-eye" aria-label={`Ratings for ${series.title}`} title="Ratings" disabled={!interactive} tabIndex={tab} onClick={() => onShowRatings(series)}><EyeIcon /></button>
          <button type="button" className="ratings-eye" aria-label={`Review ${series.title}`} title="Review" disabled={!interactive} tabIndex={tab} onClick={() => onReview(series)}><StarIcon /></button>
        </div>
      </div>

      <div className="card-spacer" />


      <div className="season-row">
        <span className="season-label">
          Watched through
          {series.watchedThroughSeason ? (
            <strong>
              {` Season ${series.watchedThroughSeason} of ${series.seasonCount}`}
            </strong>
          ) : (
            ""
          )}
        </span>
        <div className="season-pills">
          {Array.from({ length: series.seasonCount }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              className={`season-pill${series.watchedThroughSeason === n ? " active" : series.watchedThroughSeason && n < series.watchedThroughSeason ? " done" : ""}${pendingSeason === n ? (series.watchedThroughSeason === n ? " pending-clear" : " pending") : ""}`}
              aria-pressed={series.watchedThroughSeason === n} aria-busy={pendingSeason === n}
              disabled={!interactive}
              tabIndex={tab}
              onClick={async () => { setPendingSeason(n); try { await onMutate("/api/marks", { seriesId: series.id, action: "setSeason",
                  season: series.watchedThroughSeason === n ? null : n, }); } finally { setPendingSeason(null); } }}
            >
              S{n}
              {n === series.seasonCount ? " · All" : ""}
            </button>
          ))}
        </div>
      </div>

      <div className="card-bottom">
        {series.status === "watching" ? (
          <>
            <button type="button" className="nope-btn" disabled={!interactive} tabIndex={tab} aria-label={`Didn't like ${series.title}`} onClick={() => onMutate("/api/marks", { seriesId: series.id, action: "toggleDisliked" })}>✕ Didn&rsquo;t Like</button>
            <button type="button" className="nope-btn stop-btn" disabled={!interactive} tabIndex={tab} aria-label={`Stop watching ${series.title}`} onClick={() => onMutate("/api/marks", { seriesId: series.id, action: "stopWatching" })}>■ <span className="label-full">Stop Watching</span><span className="label-short">Stop</span></button>
            <a className="watch-btn" href={watchUrl(series)} target="_blank" rel="noopener noreferrer" tabIndex={tab} aria-label={`Continue watching on ${series.platformLabel}`} onClick={(e) => openWatch(e, false)}>▶ <span className="label-full">Continue Watching</span><span className="label-short">Continue</span></a>
          </>
        ) : series.status === "disliked" ? (
          <a className="watch-btn" href={watchUrl(series)} target="_blank" rel="noopener noreferrer" tabIndex={tab} aria-label={`Watch anyways on ${series.platformLabel}`} onClick={(e) => openWatch(e, true)}>▶ Watch Anyways</a>
        ) : fullyWatched ? (
          <>
            <button type="button" className="nope-btn" disabled={!interactive} tabIndex={tab} aria-label={`Didn't like ${series.title}`} onClick={() => onMutate("/api/marks", { seriesId: series.id, action: "toggleDisliked" })}>✕ Didn&rsquo;t Like</button>
            <a className="watch-btn" href={watchUrl(series)} target="_blank" rel="noopener noreferrer" tabIndex={tab} aria-label={`Watch again on ${series.platformLabel}`} onClick={(e) => openWatch(e, true)}>▶ Watch Again</a>
          </>
        ) : (
          <>
            <button type="button" className="nope-btn" disabled={!interactive} tabIndex={tab} aria-label={`Didn't like ${series.title}`} onClick={() => onMutate("/api/marks", { seriesId: series.id, action: "toggleDisliked" })}>✕ Didn&rsquo;t Like</button>
            <a className="watch-btn" href={watchUrl(series)} target="_blank" rel="noopener noreferrer" tabIndex={tab} aria-label={`Start watching on ${series.platformLabel}`} onClick={(e) => openWatch(e, true)}>▶ <span className="label-full">Start Watching</span><span className="label-short">Watch</span></a>
          </>
        )}
      </div>
    </div>
  );
}

const THEME_OPTIONS: { value: ThemePref; label: string; icon: React.ReactNode }[] = [
  {
    value: "dark",
    label: "Dark theme",
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
    ),
  },
  {
    value: "light",
    label: "Light theme",
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" /><g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5 5l1.8 1.8M17.2 17.2L19 19M19 5l-1.8 1.8M6.8 17.2L5 19" /></g></svg>
    ),
  },
  {
    value: "auto",
    label: "Auto theme (follow system)",
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" /></svg>
    ),
  },
];

function ThemeRow() {
  const [pref, setPref] = useState<ThemePref>(() =>
    typeof document === "undefined"
      ? "auto"
      : normalizeTheme(document.documentElement.dataset.themePref),
  );

  useEffect(() => {
    applyTheme(pref);
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystem = () => { if (pref === "auto") applyTheme("auto"); };
    mq.addEventListener("change", onSystem);
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY) setPref(normalizeTheme(e.newValue));
    };
    window.addEventListener("storage", onStorage);
    return () => {
      mq.removeEventListener("change", onSystem);
      window.removeEventListener("storage", onStorage);
    };
  }, [pref]);

  const choose = (value: ThemePref) => {
    setPref(value);
    try { localStorage.setItem(THEME_STORAGE_KEY, value); } catch { /* private mode */ }
    applyTheme(value);
  };

  return (
    <div className="theme-row">
      <span className="theme-label" id="theme-label">Theme</span>
      <div className="theme-btns" role="group" aria-labelledby="theme-label">
        {THEME_OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            className={`theme-btn${pref === o.value ? " active" : ""}`}
            aria-label={o.label}
            aria-pressed={pref === o.value}
            title={o.label}
            onClick={() => choose(o.value)}
          >
            {o.icon}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function TrackflixApp({
  initialState,
  signOutAction,
}: {
  initialState: TrackflixState;
  signOutAction: () => Promise<void>;
}) {
  const [state, setState] = useState(initialState);
  const [list, setList] = useState<ListKey>("toWatch");
  const [platform, setPlatform] = useState("all");
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [displayIndex, setDisplayIndex] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [settling, setSettling] = useState(false);
  const [reviewing, setReviewing] = useState<SeriesItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [ratingsFor, setRatingsFor] = useState<SeriesItem | null>(null);
  const [barsVisible, setBarsVisible] = useState(true);
  const [standalone, setStandalone] = useState(false);
  const [pullY, setPullY] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [notifDismissed, setNotifDismissed] = useState(false);
  const [pushNote, setPushNote] = useState<string | null>(null);
  const [notificationsOn, setNotificationsOn] = useState<boolean | null>(null);
  const [notificationsBusy, setNotificationsBusy] = useState(false);
  const pull = useRef<{ pointerId: number; startX: number; startY: number; active: boolean } | null>(null);
  const deckScrollRef = useRef<HTMLDivElement>(null);
  const scrollTracker = useRef({ lastY: 0, accum: 0, showY: 0, toggleAt: 0 });
  const menuRef = useRef<HTMLDivElement>(null);

  const deckRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastT: number;
    velocity: number;
    moved: boolean;
    peekDir: number;
  } | null>(null);
  const suppressClick = useRef(false);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const counts = useMemo(() => listCounts(state.series), [state.series]);

  const rawVisible = useMemo(
    () =>
      state.series
        .filter(
          (s) =>
            inList(s, list) &&
            (platform === "all" || s.platform === platform) &&
            matchesSearch(s, query),
        )
        // Ordered by the user's own review rating, highest first;
        // unrated shows after, keeping catalog order within each group.
        .map((s, i) => ({ s, i }))
        .sort((a, b) => {
          const ra = a.s.review?.rating ?? null;
          const rb = b.s.review?.rating ?? null;
          if (ra !== null && rb !== null) return rb - ra || a.i - b.i;
          if (ra !== null) return -1;
          if (rb !== null) return 1;
          return a.i - b.i;
        })
        .map(({ s }) => s),
    [state.series, list, platform, query],
  );

  // Freeze-in-place (To Watch): snapshot membership/order on entry;
  // saves update cards in place, nothing moves until tab leave/re-entry/reload.
  const [freezeGen, setFreezeGen] = useState(0);
  const freezeKey = `${list}|${platform}|${query}|${freezeGen}`;
  const [frozen, setFrozen] = useState<{ key: string; ids: string[] } | null>(null);
  useEffect(() => {
    if (list === "toWatch") setFrozen({ key: freezeKey, ids: rawVisible.map((s) => s.id) });
    else setFrozen(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [freezeKey]);
  const visible = useMemo(() => {
    if (list !== "toWatch" || !frozen || frozen.key !== freezeKey) return rawVisible;
    const byId = new Map(state.series.map((s) => [s.id, s]));
    return frozen.ids.map((id) => byId.get(id)).filter((s): s is SeriesItem => !!s);
  }, [list, frozen, freezeKey, rawVisible, state.series]);

  const clampedIndex = Math.min(index, Math.max(0, visible.length - 1));
  const current: SeriesItem | undefined = visible[clampedIndex];
  const listLabel = LISTS.find((l) => l.key === list)?.label ?? "";

  useEffect(() => {
    setIndex(0);
    setDisplayIndex(0);
    setDragX(0);
    // Tab/filter/search change: deck back to top, bars visible, tracker reset.
    if (deckScrollRef.current) deckScrollRef.current.scrollTop = 0;
    scrollTracker.current = { lastY: 0, accum: 0, showY: 0, toggleAt: 0 };
    setBarsVisible(true);
  }, [list, platform, query]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // App badge = due new-season notifications until the popup is closed.
  useEffect(() => {
    setAppBadgeCount(notifDismissed ? 0 : state.notifications.length);
  }, [state.notifications.length, notifDismissed]);

  const refreshNotificationsState = useCallback(async () => {
    try {
      const sub = await currentPushSubscription();
      setNotificationsOn(!!sub && typeof Notification !== "undefined" && Notification.permission === "granted");
    } catch { setNotificationsOn(false); }
  }, []);

  useEffect(() => { void refreshNotificationsState(); }, [refreshNotificationsState, menuOpen]);

  async function enableAlerts() {
    try {
      const note = await enablePushAlerts(state.vapidPublicKey);
      setPushNote(note);
      setToast(note);
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Couldn\u2019t turn on notifications");
    } finally {
      await refreshNotificationsState();
    }
  }

  async function toggleNotifications() {
    if (notificationsBusy) return;
    setNotificationsBusy(true);
    try {
      if (notificationsOn) {
        const note = await disablePushAlerts();
        setPushNote(note);
        setToast(note);
      } else {
        await enableAlerts();
      }
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Couldn\u2019t update notifications");
    } finally {
      await refreshNotificationsState();
      setNotificationsBusy(false);
    }
  }

  // Custom pull-to-refresh only in the installed PWA (iOS standalone has
  // no native PTR); browser tabs keep native pull-to-refresh, no double.
  useEffect(() => {
    const mq = window.matchMedia("(display-mode: standalone)");
    const nav = navigator as Navigator & { standalone?: boolean };
    const update = () => setStandalone(mq.matches || nav.standalone === true);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  // Keep index valid if marks shrink the current list.
  useEffect(() => {
    if (index > Math.max(0, visible.length - 1)) {
      setIndex(Math.max(0, visible.length - 1));
      setDisplayIndex(Math.max(0, visible.length - 1));
    }
  }, [visible.length, index]);

  const go = useCallback(
    (delta: number) => {
      setIndex((i) => {
        const next = Math.min(Math.max(0, i + delta), Math.max(0, visible.length - 1));
        if (next !== i) {
          setSettling(true);
          if (settleTimer.current) clearTimeout(settleTimer.current);
          settleTimer.current = setTimeout(() => {
            setDisplayIndex(next);
            setSettling(false);
          }, 380);
        }
        return next;
      });
      setDragX(0);
    },
    [visible.length],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (reviewing || ratingsFor || aboutOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, reviewing, ratingsFor, aboutOpen]);

  async function mutate(url: string, body: unknown) {
    try {
      setState(await postJson(url, body));
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Something went wrong");
    }
  }

  /* ---------- top/bottom bar scroll-hide (exact Space behavior) ---------- */
  function onDeckScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    const y = el.scrollTop;
    const maxY = el.scrollHeight - el.clientHeight;
    // Layout always fits the viewport: no scrollable overflow, bars stay visible.
    if (maxY <= 0) return;
    const tr = scrollTracker.current;
    const delta = y - tr.lastY;
    tr.lastY = y;
    if (y <= 8) {
      if (!barsVisible) { setBarsVisible(true); tr.toggleAt = performance.now(); }
      tr.accum = 0;
      tr.showY = y;
      return;
    }
    if (delta === 0) return;
    // Anti-bounce: 450ms after a toggle, ignore upward deltas pinned at bottom.
    if (performance.now() - tr.toggleAt < 450 && delta < 0 && y >= maxY - 1) return;
    tr.accum = Math.sign(delta) === Math.sign(tr.accum) ? tr.accum + delta : delta;
    if (barsVisible && y > 80 && y > tr.showY + 120 && tr.accum > 28) {
      setBarsVisible(false);
      setMenuOpen(false);
      tr.toggleAt = performance.now();
      tr.accum = 0;
    } else if (!barsVisible && tr.accum < -12) {
      setBarsVisible(true);
      tr.showY = y;
      tr.toggleAt = performance.now();
      tr.accum = 0;
    }
  }

  /* ---------- custom pull-to-refresh (standalone only) ---------- */
  async function refreshState() {
    setRefreshing(true);
    setPullY(ptrVisualPull(PTR_THRESHOLD));
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (!res.ok) throw new Error("Refresh failed");
      const data = await res.json();
      const fresh = (data.state ?? data) as TrackflixState;
      // A newer build is deployed: take it now instead of needing a
      // close/reopen. Update the SW, keep tab/filter/search/card, reload.
      if (isNewerAppVersion(state.appVersion, fresh.appVersion)) {
        try {
          sessionStorage.setItem("trackflix-ui", JSON.stringify({ list, platform, query, index: clampedIndex }));
        } catch { /* private mode */ }
        setToast("Updating to the latest version\u2026");
        try {
          const reg = await navigator.serviceWorker?.getRegistration();
          await reg?.update();
          reg?.waiting?.postMessage({ type: "SKIP_WAITING" });
        } catch { /* reload below still fetches fresh HTML/JS */ }
        window.location.reload();
        return;
      }
      // Keep tab/filter/search/index: only the data is replaced.
      setFreezeGen((g) => g + 1); // re-freeze snapshot from refreshed data
      setState(fresh);
    } catch {
      setToast("Couldn\u2019t refresh \u2014 check your connection");
    } finally {
      setRefreshing(false);
      setPullY(0);
    }
  }

  // Restore tab/filter/search/card after a pull-refresh version update.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("trackflix-ui");
      if (!raw) return;
      sessionStorage.removeItem("trackflix-ui");
      const ui = JSON.parse(raw) as { list?: string; platform?: string; query?: string; index?: number };
      if (ui.list && LISTS.some((l) => l.key === ui.list)) setList(ui.list as ListKey);
      if (typeof ui.platform === "string") setPlatform(ui.platform);
      if (typeof ui.query === "string") setQuery(ui.query);
      if (typeof ui.index === "number" && ui.index > 0) {
        const t = setTimeout(() => { setIndex(ui.index as number); setDisplayIndex(ui.index as number); }, 60);
        return () => clearTimeout(t);
      }
    } catch { /* ignore */ }
  }, []);
  function onShellPointerDown(e: React.PointerEvent) {
    if (!standalone || refreshing || reviewing || ratingsFor || aboutOpen || menuOpen) return;
    if (e.pointerType === "mouse") return;
    const target = e.target as HTMLElement;
    // Only exclude true chrome/text entry. Card buttons, season pills and
    // filter pills must still start a pull (click is suppressed if the
    // pull activates), otherwise most of the card is a dead zone.
    if (target.closest("input, textarea, .bottom-nav, .modal-backdrop, .avatar-wrap, .watch-btn")) return;
    // A scrollable description owns vertical drags that start on it;
    // pull-to-refresh still starts anywhere else on the card.
    if (target.closest(".why.is-scrollable")) return;
    pull.current = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, active: false };
  }
  function onShellPointerMove(e: React.PointerEvent) {
    const d = pull.current;
    if (!d || e.pointerId !== d.pointerId || refreshing) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.active) {
      const intent = ptrIntent(dx, dy);
      if (intent === "horizontal") { pull.current = null; return; } // card swipe wins
      if (intent === "pull") d.active = true;
      else return;
    }
    setPullY(ptrVisualPull(dy));
  }
  function endPull(e: React.PointerEvent, cancelled = false) {
    const d = pull.current;
    if (!d || e.pointerId !== d.pointerId) return;
    pull.current = null;
    const dy = e.clientY - d.startY;
    if (d.active) {
      // A real pull must not also click the button it started on.
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 350);
    }
    if (ptrShouldRefresh(d.active, dy, cancelled)) void refreshState();
    else setPullY(0);
  }

  /* ---------- swipe / drag ---------- */
  function cardWidth() {
    const el = deckRef.current?.querySelector<HTMLElement>(".card.current");
    return el?.offsetWidth ?? 486;
  }

  function onPointerDown(e: React.PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const peekEl = (e.target as HTMLElement).closest<HTMLElement>("[data-peek]");
    // Controls on the current card own their clicks: capturing the
    // pointer on the deck retargets the click away from the button/
    // link, which made Watch (and other card buttons) do nothing.
    if (!peekEl && (e.target as HTMLElement).closest("a, button, input, textarea, select")) return;
    drag.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastT: performance.now(),
      velocity: 0,
      moved: false,
      peekDir: peekEl ? Number(peekEl.dataset.peek) : 0,
    };
    deckRef.current?.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.abs(dx) < 6) return;
    if (!d.moved && Math.abs(dy) > Math.abs(dx)) {
      // Vertical intent: hand the gesture to the browser (pull-to-refresh); cancel the drag.
      try { deckRef.current?.releasePointerCapture(d.pointerId); } catch { /* noop */ }
      drag.current = null;
      return;
    }
    d.moved = true;
    setDragging(true);
    const now = performance.now();
    const dt = Math.max(1, now - d.lastT);
    d.velocity = (e.clientX - d.lastX) / dt;
    d.lastX = e.clientX;
    d.lastT = now;
    // Rubber-band at the ends; no wrap.
    const atStart = clampedIndex === 0 && dx > 0;
    const atEnd = clampedIndex >= visible.length - 1 && dx < 0;
    setDragX(atStart || atEnd ? dx * 0.35 : dx);
  }

  function endDrag(e: React.PointerEvent, cancelled = false) {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    drag.current = null;
    setDragging(false);
    const dx = e.clientX - d.startX;
    if (!d.moved) {
      setDragX(0);
      if (!cancelled && d.peekDir !== 0) go(d.peekDir);
      return;
    }
    suppressClick.current = true;
    setTimeout(() => (suppressClick.current = false), 80);
    const threshold = Math.min(96, cardWidth() * 0.22);
    const flick = Math.abs(d.velocity) > 0.45 && Math.abs(dx) > 24;
    if (!cancelled && (dx <= -threshold || (flick && d.velocity < 0))) go(1);
    else if (!cancelled && (dx >= threshold || (flick && d.velocity > 0))) go(-1);
    else {
      setSettling(true);
      setDragX(0);
      if (settleTimer.current) clearTimeout(settleTimer.current);
      settleTimer.current = setTimeout(() => setSettling(false), 380);
    }
  }

  const windowed = [clampedIndex - 1, clampedIndex, clampedIndex + 1].filter(
    (i) => i >= 0 && i < visible.length,
  );

  return (
    <>
      {(pullY > 2 || refreshing) && (
        <div
          className="ptr-indicator"
          style={{
            opacity: refreshing ? 1 : ptrProgress(pullY / 0.6),
            transform: `translateX(-50%) translateY(${Math.min(pullY, 40)}px)`,
          }}
          aria-hidden
        >
          <PtrSpinner progress={refreshing ? 1 : ptrProgress(pullY / 0.6)} spinning={refreshing} />
        </div>
      )}
    <main
      className={`shell${standalone ? " ptr-enabled" : ""}`}
      onPointerDown={onShellPointerDown}
      onPointerMove={onShellPointerMove}
      onPointerUp={(e) => endPull(e)}
      onPointerCancel={(e) => endPull(e, true)}
      onClickCapture={(e) => {
        if (suppressClick.current) { e.preventDefault(); e.stopPropagation(); }
      }}
      style={{
        transform: pullY ? `translateY(${pullY}px)` : undefined,
        transition: pull.current?.active || refreshing ? "none" : "transform 260ms ease-out",
      }}
    >
      <div className={`top-spacer${barsVisible ? "" : " bars-hidden"}`} aria-hidden />
      <header
        className={`header${barsVisible ? "" : " bars-hidden"}`}
        aria-hidden={!barsVisible || undefined}
        inert={!barsVisible}
      >
        <Brand /><InstallBanner />
        <div className="avatar-wrap" ref={menuRef}>
          <button
            className="avatar-btn"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label="Account menu"
            onClick={() => setMenuOpen((o) => !o)}
          >
            {state.user.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={state.user.image} alt="" referrerPolicy="no-referrer" />
            ) : (
              <span className="avatar-fallback">{(state.user.name ?? state.user.email).charAt(0).toUpperCase()}</span>
            )}
          </button>
          {menuOpen && (
            <div className="avatar-menu" role="menu">
              {state.user.name && <p className="menu-name">{state.user.name}</p>}
              <p className="menu-email">{state.user.email}</p>
              {state.isAdmin && (
                <a className="menu-item menu-link" role="menuitem" href="/admin">Admin</a>
              )}
              <ThemeRow />
              <div className="notifications-row">
                <span className="theme-label" id="notifications-label">Notifications</span>
                <button
                  type="button"
                  className={`notifications-toggle${notificationsOn ? " on" : ""}`}
                  role="switch"
                  aria-checked={!!notificationsOn}
                  aria-labelledby="notifications-label"
                  disabled={notificationsBusy || notificationsOn === null}
                  onClick={() => void toggleNotifications()}
                >
                  <span className="notifications-toggle-thumb" aria-hidden />
                  <span className="notifications-toggle-text">{notificationsOn ? "On" : "Off"}</span>
                </button>
              </div>
              <button className="menu-item" role="menuitem" onClick={() => { setMenuOpen(false); setAboutOpen(true); }}>
                About
              </button>
              <form action={signOutAction}>
                <button className="menu-item signout" type="submit" role="menuitem">Sign out</button>
              </form>
            </div>
          )}
        </div>
      </header>

      <div className="search-wrap">
        <input
          className="search"
          type="search"
          placeholder="Search a title or genre…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search a title or genre"
        />
        {query && (
          <button type="button" className="search-clear" aria-label="Clear search" onClick={() => setQuery("")}>×</button>
        )}
      </div>

      <div className="platforms" role="tablist" aria-label="Platform">
        {PLATFORMS.map((p) => (
          <button
            key={p.key}
            role="tab"
            aria-selected={platform === p.key}
            className={`platform-pill ${p.key}${platform === p.key ? " active" : ""}`}
            onClick={() => setPlatform(p.key)}
          >
            {p.label}
          </button>
        ))}
      </div>

      {current ? (
        <>
          <div className="counter-row">
            <button
              className="arrow prev"
              onClick={() => go(-1)}
              disabled={clampedIndex === 0}
              aria-label="Previous series"
            >
              <svg viewBox="0 0 24 24" aria-hidden><path d="m14.5 5-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            <p className="position" aria-live="polite">
              <strong>
                {Math.min(displayIndex, visible.length - 1) + 1} of {visible.length}
              </strong>
              <span className="position-rest"> · {listLabel} · swipe</span>
            </p>
            <button
              className="arrow next"
              onClick={() => go(1)}
              disabled={clampedIndex >= visible.length - 1}
              aria-label="Next series"
            >
              <svg viewBox="0 0 24 24" aria-hidden><path d="m9.5 5 7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </div>

          <div id="deck-scroll" className="deck-scroll" ref={deckScrollRef} onScroll={onDeckScroll}>
          <div
            className="deck"
            ref={deckRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={(e) => endDrag(e)}
            onPointerCancel={(e) => endDrag(e, true)}
            onClickCapture={(e) => {
              if (suppressClick.current) {
                e.preventDefault();
                e.stopPropagation();
              }
            }}
            onDragStart={(e) => e.preventDefault()}
          >
            {windowed.map((i) => {
              const offset = i - clampedIndex;
              const isCurrent = offset === 0;
              return (
                <article
                  key={visible[i].id}
                  className={`card${isCurrent ? " current" : " peek-card"}`}
                  data-peek={isCurrent ? undefined : offset}
                  aria-hidden={!isCurrent || undefined}
                  style={{
                    transform: `translateX(calc(-50% + ${offset} * (var(--card-w) + var(--card-gap)) + ${dragX}px)) translateY(-50%) scale(${isCurrent ? 1 : 0.985})`,
                    transition: dragging
                      ? "none"
                      : "transform 380ms cubic-bezier(.22,.9,.28,1), opacity 380ms ease",
                    zIndex: isCurrent ? 2 : 1,
                    opacity: isCurrent ? 1 : 0.55,
                  }}
                >
                  <SeriesCard
                    series={visible[i]}
                    badgeYear={state.badgeYear}
                    interactive={isCurrent && !settling}
                    onMutate={mutate}
                    onShowRatings={setRatingsFor}
                    onReview={setReviewing}
                  />
                </article>
              );
            })}
          </div>

          </div>
        </>
      ) : (
        <div id="deck-scroll" className="deck-scroll" ref={deckScrollRef} onScroll={onDeckScroll}>
        <div className="empty">
          Nothing here{query ? ` matching “${query}”` : ""} in {listLabel}.
          <br />
          Try another list, platform, or search.
        </div>
        </div>
      )}

      <div className={`bottom-spacer${barsVisible ? "" : " bars-hidden"}`} aria-hidden />
      <nav
        className={`bottom-nav${barsVisible ? "" : " bars-hidden"}`}
        aria-label="Series lists"
        aria-hidden={!barsVisible || undefined}
        inert={!barsVisible}
      >
        {LISTS.map((l) => (
          <button
            key={l.key}
            className={list === l.key ? "active" : ""}
            aria-pressed={list === l.key}
            onClick={() => setList(l.key)}
          >
            <span className="nav-icon">
              {LIST_ICONS[l.key]}
              <span className="count">{counts[l.key]}</span>
            </span>
            <span className="nav-label">{l.label}</span>
          </button>
        ))}
      </nav>

            {aboutOpen && (
        <div className="modal-backdrop" onClick={() => setAboutOpen(false)}>
          <div className="modal about-modal" role="dialog" aria-modal="true" aria-label="About Trackflix"
            onClick={(e) => e.stopPropagation()}>
            <h2>How series are chosen</h2>
            <p>Trackflix is a short list of genuinely great series — not everything that is new.
              A series is added only if it is available on {state.criteria.enabledServices.map((s) => ({netflix:"Netflix",prime:"Prime Video",max:"HBO Max",apple:"Apple TV+",disney:"Disney+",starz:"Starz"} as Record<string,string>)[s] ?? s).join(", ")}
              {state.criteria.minYear ? `, was produced in ${state.criteria.minYear} or later` : ""}
              {state.criteria.includeAnimation ? ", with acclaimed animation included" : ", with animation excluded"},
              and clears at least {state.criteria.requireSignals} of these quality signals:</p>
            <ul className="about-list">
              <li>Rotten Tomatoes at least {state.criteria.minRottenTomatoes}%</li>
              <li>Metacritic at least {state.criteria.minMetacritic}</li>
              <li>IMDb at least {state.criteria.minImdb} from {state.criteria.minImdbVotes.toLocaleString()}+ votes</li>
              <li>A major award or nomination, or a strong place on critics&apos; year-end lists</li>
            </ul>
            <p>New seasons of listed series are updated as they arrive. Series are never removed
              by a refresh, and your marks and reviews are always yours alone.</p>
            <button className="about-close" onClick={() => setAboutOpen(false)}>Close</button>
          </div>
        </div>
      )}

      {ratingsFor && (
        <RatingsModal
          series={state.series.find((x) => x.id === ratingsFor.id) ?? ratingsFor}
          onClose={() => setRatingsFor(null)}
          onReview={(s) => { setRatingsFor(null); setReviewing(s); }}
        />
      )}

      {reviewing && (
        <ReviewModal
          series={reviewing}
          onClose={() => setReviewing(null)}
          onSave={async (rating, comment) => {
            await mutate("/api/review", {
              seriesId: reviewing.id,
              rating,
              comment,
            });
            setReviewing(null);
          }}
        />
      )}

      {!notifDismissed && state.notifications.length > 0 && (
        <div className="modal-backdrop">
          <div className="modal notif-modal" role="dialog" aria-modal="true" aria-label="New seasons out">
            <h3>★ New {state.notifications.length === 1 ? "season" : "seasons"} out</h3>
            <p className="sub">Shows you rated 7 or higher:</p>
            <ul className="notif-list">
              {state.notifications.map((n) => (
                <li key={`${n.seriesId}-${n.season}`}>
                  <strong>{n.title}</strong> Season {n.season}
                  <span> · {n.platformLabel}</span>
                </li>
              ))}
            </ul>
            {pushNote && <p className="notif-note">{pushNote}</p>}
            <div className="notif-actions">
              {state.pushConfigured &&
                typeof Notification !== "undefined" &&
                Notification.permission === "default" && (
                  <button type="button" className="notif-enable" onClick={() => void enableAlerts()}>
                    Turn on notifications
                  </button>
                )}
              <button
                type="button"
                className="about-close notif-close"
                onClick={() => {
                  const items = state.notifications.map((n) => ({
                    seriesId: n.seriesId, season: n.season,
                  }));
                  setNotifDismissed(true);
                  setAppBadgeCount(0);
                  void mutate("/api/notifications/seen", { items });
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
    </>
  );
}

function ReviewModal({
  series,
  onClose,
  onSave,
}: {
  series: SeriesItem;
  onClose: () => void;
  onSave: (rating: number | null, comment: string) => Promise<void>;
}) {
  const [rating, setRating] = useState<number | null>(series.review?.rating ?? null);
  const [comment, setComment] = useState(series.review?.comment ?? "");
  const [saving, setSaving] = useState(false);

  async function save(r: number | null, c: string) {
    setSaving(true);
    try {
      await onSave(r, c);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal review-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Review ${series.title}`}
        onClick={(e) => e.stopPropagation()}
      >
        <h3>{series.title}</h3>
        <p className="sub">Your review — only you see it.</p>
        <div className="star-picker" role="radiogroup" aria-label="Rating out of 10">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} out of 10`}
              className={rating !== null && n <= rating ? "on" : ""}
              onClick={() => setRating(rating === n ? null : n)}
            >
              ★
            </button>
          ))}
        </div>
        <p className="rating-readout">
          {rating ? `${rating}/10` : "No rating"}
        </p>
        <textarea
          value={comment}
          maxLength={500}
          placeholder="What did you think? (optional)"
          onChange={(e) => setComment(e.target.value)}
          aria-label="Review comment"
        />
        <p className="char-count">{comment.length}/500</p>
        <div className="modal-actions">
          {(series.review?.rating || series.review?.comment) && (
            <button
              className="btn-clear"
              disabled={saving}
              onClick={() => save(null, "")}
            >
              Delete
            </button>
          )}
          <button className="btn-cancel" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button
            className="btn-save"
            disabled={saving}
            onClick={() => save(rating, comment.trim())}
          >
            {saving ? "Saving…" : "Save review"}
          </button>
        </div>
      </div>
    </div>
  );
}
