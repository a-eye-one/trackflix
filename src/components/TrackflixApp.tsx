"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LISTS,
  PLATFORMS,
  inList,
  listCounts,
  matchesSearch,
  statusBadge,
  watchUrl,
  type ListKey,
  type SeriesItem,
} from "@/lib/logic";
import type { TrackflixState } from "@/lib/state";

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

function Stars({ rating }: { rating: number }) {
  return (
    <span className="stars" aria-label={`${rating} out of 10`}>
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className={i < rating ? "" : "off"}>★</span>
      ))}
    </span>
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
  const [reviewing, setReviewing] = useState<SeriesItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const touchX = useRef<number | null>(null);

  const counts = useMemo(() => listCounts(state.series), [state.series]);

  const visible = useMemo(
    () =>
      state.series.filter(
        (s) =>
          inList(s, list) &&
          (platform === "all" || s.platform === platform) &&
          matchesSearch(s, query),
      ),
    [state.series, list, platform, query],
  );

  const clampedIndex = Math.min(index, Math.max(0, visible.length - 1));
  const current: SeriesItem | undefined = visible[clampedIndex];
  const listLabel = LISTS.find((l) => l.key === list)?.label ?? "";

  useEffect(() => setIndex(0), [list, platform, query]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const go = useCallback(
    (delta: number) => {
      setIndex((i) =>
        Math.min(Math.max(0, i + delta), Math.max(0, visible.length - 1)),
      );
    },
    [visible.length],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (reviewing) return;
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, reviewing]);

  async function mutate(url: string, body: unknown) {
    try {
      setState(await postJson(url, body));
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Something went wrong");
    }
  }

  async function onRefresh() {
    if (!state.isAdmin) {
      setToast(
        state.lastRefreshedAt
          ? `Catalog last refreshed ${new Date(state.lastRefreshedAt).toLocaleDateString()}`
          : "Catalog refresh is admin-only",
      );
      return;
    }
    setRefreshing(true);
    try {
      const res = await fetch("/api/admin/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Refresh failed");
      if (data.state) setState(data.state);
      setToast(data.note ?? "Catalog refreshed");
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Refresh failed");
    } finally {
      setRefreshing(false);
    }
  }

  const badge = current ? statusBadge(current, state.badgeYear) : null;

  return (
    <main className="shell">
      <header className="header">
        <div className="user-chip">
          {state.user.image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={state.user.image} alt="" referrerPolicy="no-referrer" />
          )}
          <span className="user-email">{state.user.email}</span>
          <form action={signOutAction}>
            <button type="submit">Sign out</button>
          </form>
        </div>
        <img className="logo-icon" src="/trackflix-icon.png" alt="" aria-hidden />
        <h1 className="logo">
          TRACK<span className="flix">FLIX</span>
        </h1>
        <p className="tagline">THE BEST SERIES, CHECKED OFF</p>
        <button
          className="refresh-pill"
          onClick={onRefresh}
          disabled={refreshing}
          title={
            state.lastRefreshedAt
              ? `Last refreshed ${new Date(state.lastRefreshedAt).toLocaleString()}`
              : undefined
          }
        >
          {refreshing ? "Refreshing…" : "↻ Refresh"}
        </button>
      </header>

      <input
        className="search"
        type="search"
        placeholder="Search a title or genre…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Search a title or genre"
      />

      <div className="platforms" role="tablist" aria-label="Platform">
        {PLATFORMS.map((p) => (
          <button
            key={p.key}
            role="tab"
            aria-selected={platform === p.key}
            className={`platform-pill${platform === p.key ? " active" : ""}`}
            onClick={() => setPlatform(p.key)}
          >
            {p.label}
          </button>
        ))}
      </div>

      {current ? (
        <>
          <p className="position">
            {clampedIndex + 1} of {visible.length} · {listLabel} · swipe
          </p>
          <div className="carousel">
            {clampedIndex > 0 && <div className="peek left" aria-hidden />}
            {clampedIndex < visible.length - 1 && (
              <div className="peek right" aria-hidden />
            )}
            <button
              className="arrow prev"
              onClick={() => go(-1)}
              disabled={clampedIndex === 0}
              aria-label="Previous series"
            >
              ‹
            </button>
            <article
              className="card"
              onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
              onTouchEnd={(e) => {
                if (touchX.current === null) return;
                const dx = e.changedTouches[0].clientX - touchX.current;
                if (dx <= -48) go(1);
                else if (dx >= 48) go(-1);
                touchX.current = null;
              }}
              onPointerDown={(e) => {
                if (e.pointerType === "mouse") touchX.current = e.clientX;
              }}
              onPointerUp={(e) => {
                if (e.pointerType !== "mouse" || touchX.current === null) return;
                const dx = e.clientX - touchX.current;
                if (dx <= -64) go(1);
                else if (dx >= 64) go(-1);
                touchX.current = null;
              }}
            >
              <h2>{current.title}</h2>
              <div className="badges">
                <span className={`badge ${current.platform}`}>
                  {current.platformLabel}
                </span>
                {badge && (
                  <span className={`badge ${badge.kind}`}>{badge.text}</span>
                )}
              </div>
              <p className="meta">
                {current.genre} · {current.years} · {current.seasonsLabel}
                {current.newSeasonLabel && (
                  <>
                    {" · "}
                    <span className="new-season">{current.newSeasonLabel}</span>
                  </>
                )}
              </p>
              <p className="why">{current.why}</p>

              {current.review && (current.review.rating !== null || current.review.comment) && (
                <div className="review-strip">
                  {current.review.rating !== null && (
                    <>
                      <Stars rating={current.review.rating} />
                      <span className="review-label">
                        {current.review.rating}/10 · YOUR REVIEW
                      </span>
                    </>
                  )}
                  {current.review.comment && (
                    <p className="comment">“{current.review.comment}”</p>
                  )}
                </div>
              )}

              <div className="actions">
                <button
                  className={`toggle-btn watched${current.status === "watched" ? " active" : ""}`}
                  aria-pressed={current.status === "watched"}
                  onClick={() =>
                    mutate("/api/marks", {
                      seriesId: current.id,
                      action: "toggleWatched",
                    })
                  }
                >
                  ✓ Watched
                </button>
                <button
                  className={`toggle-btn disliked${current.status === "disliked" ? " active" : ""}`}
                  aria-pressed={current.status === "disliked"}
                  onClick={() =>
                    mutate("/api/marks", {
                      seriesId: current.id,
                      action: "toggleDisliked",
                    })
                  }
                >
                  ✕ Started, did not like
                </button>
              </div>

              <div className="season-row">
                <span className="season-label">
                  Watched through
                  {current.watchedThroughSeason
                    ? ` Season ${current.watchedThroughSeason} of ${current.seasonCount}`
                    : ""}
                </span>
                <div className="season-pills">
                  {Array.from({ length: current.seasonCount }, (_, i) => i + 1).map(
                    (n) => (
                      <button
                        key={n}
                        className={`season-pill${current.watchedThroughSeason === n ? " active" : ""}`}
                        aria-pressed={current.watchedThroughSeason === n}
                        onClick={() =>
                          mutate("/api/marks", {
                            seriesId: current.id,
                            action: "setSeason",
                            season:
                              current.watchedThroughSeason === n ? null : n,
                          })
                        }
                      >
                        S{n}
                        {n === current.seasonCount ? " · All" : ""}
                      </button>
                    ),
                  )}
                </div>
              </div>

              <button className="review-btn" onClick={() => setReviewing(current)}>
                ★{" "}
                {current.review?.rating
                  ? `${current.review.rating}/10 — Edit your review`
                  : "Rate / review"}
              </button>

              <a
                className="watch-btn"
                href={watchUrl(current)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  mutate("/api/marks", {
                    seriesId: current.id,
                    action: "watchNow",
                  })
                }
              >
                ▶ Watch Now on {current.platformLabel} ↗
              </a>
            </article>
            <button
              className="arrow next"
              onClick={() => go(1)}
              disabled={clampedIndex >= visible.length - 1}
              aria-label="Next series"
            >
              ›
            </button>
          </div>
          <p className="swipe-hint">Swipe the card left or right</p>
        </>
      ) : (
        <div className="empty" style={{ marginTop: 28 }}>
          Nothing here{query ? ` matching “${query}”` : ""} in {listLabel}.
          <br />
          Try another list, platform, or search.
        </div>
      )}

      <div className="reset-row">
        <button
          className="reset-btn"
          onClick={() => {
            if (
              window.confirm(
                "Clear all your marks and start over? Your reviews are kept.",
              )
            ) {
              mutate("/api/reset", {});
            }
          }}
        >
          Clear all marks and start over
        </button>
      </div>

      <nav className="bottom-nav" aria-label="Lists">
        {LISTS.map((l) => (
          <button
            key={l.key}
            className={list === l.key ? "active" : ""}
            aria-pressed={list === l.key}
            onClick={() => setList(l.key)}
          >
            {l.label}
            <span className="count">{counts[l.key]}</span>
          </button>
        ))}
      </nav>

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

      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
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
        className="modal"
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
