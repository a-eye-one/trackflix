# Trackflix

**The best series, checked off.** Trackflix is a multi-tenant PWA for
discovering and tracking great series across Netflix, Prime Video, HBO Max,
Apple TV, Disney+ and Starz. Everyone signs in with Google and gets their
own watched list, season progress, and reviews over a shared catalog.

**Live: https://trackflix-ebon.vercel.app**

<!-- Demo GIF to be added here -->

## Stack

- **Next.js 15** (App Router, TypeScript) — UI + API routes, installable PWA
- **Auth.js / NextAuth v5** with the Google provider — no passwords
- **Postgres via Prisma** — `users`, shared `series` catalog, per-user
  `user_series` marks, `reviews`, and admin-editable `catalog_settings`
- **Vercel** (hosting) + **Neon** (Postgres)
- **GitHub Actions** — CI/CD: every merge to `main` tests, typechecks,
  lints, builds and deploys to Vercel production

Per-user isolation: the database user id comes only from the signed-in
session (Google `sub` claim → `users.google_subject`). API routes never
accept a client-supplied user id, and every mark/review query is scoped by
the session user.

## How it works

- **Shared catalog** in the database (seeded from `prisma/catalog.json`,
  then kept current by the weekly refresh — see below): title, platform,
  genre, years, seasons, "why" blurb (scrollable when long), new-season
  badge, and Rotten Tomatoes / Metacritic / IMDb scores.
- **Per user**: status (`watching` / `watched` / `disliked`),
  watched-through season (independent of status; partial progress stays in
  To Watch), and a review (1–10 stars and/or a ≤500-char comment).
- **Lists**: To Watch (unwatched seasons remaining, not Watching or
  Nope'd), All, Watching, Watched, Didn't Like — swipeable card carousel.
  Watched state is set with the watched-through season pills (no Watched
  button); the **Nope** button (between Review and Watch Now) marks a
  series disliked and sends it to the Didn't Like tab.
  (always fits the phone screen, pull-to-refresh in the PWA) with search
  and platform filters.
- **Ratings popup**: the eye button on your review card opens all ratings
  at a glance — yours, Rotten Tomatoes, Metacritic, IMDb, and the
  Trackflix average across users.
- **Theme**: dark / light / auto (auto by default) icon buttons in the
  avatar menu, next to About and Sign out.
- **Watch Now** opens the platform's own search (Prime Video for Prime,
  HBO Max, …) in a new tab and moves the series to Watching.
- **"New in <year>" badge** rolls over automatically each year; stale-year
  badges hide until the refresh re-flags them.

New users start empty (whole catalog in To Watch).

## How series are chosen (admin criteria)

Admins (`ADMIN_EMAILS`) get an **Admin** page from the avatar menu to edit
the selection criteria; everyone else sees the same criteria explained in
**About**. Current defaults: produced since 2005, available on one of the
six services, acclaimed animation included, and at least 2 of —
Rotten Tomatoes ≥ 85%, Metacritic ≥ 75, IMDb ≥ 7.8 (≥10k votes), major
award/nomination or strong critics' year-end lists. Series are never
removed, and refreshes never touch marks or reviews.

## Catalog refresh (weekly, no code change)

The catalog lives in the database, so updates need no code change or
redeploy. A weekly job (Fridays) — and on request — researches current
great series against the admin criteria, diffs against
`GET /api/admin/catalog`, and POSTs additions/updates (seasons, badges,
platform ratings) to `/api/admin/refresh`. Upsert-only: nothing is
removed, no user's marks or reviews are touched.

Auth is a signed-in `ADMIN_EMAILS` user OR
`Authorization: Bearer <CATALOG_ADMIN_TOKEN>` for the refresh job:

```bash
curl -H "Authorization: Bearer $CATALOG_ADMIN_TOKEN" \
  https://trackflix-ebon.vercel.app/api/admin/catalog
curl -X POST -H "Authorization: Bearer $CATALOG_ADMIN_TOKEN" \
  -H "Content-Type: application/json" -d @catalog.json \
  https://trackflix-ebon.vercel.app/api/admin/refresh
```

```json
{ "badgeYear": 2027, "series": [ { "id": "severance", "title": "Severance",
  "platform": "apple", "platformLabel": "Apple TV", "genre": "Sci-fi thriller",
  "years": "2022–", "seasonCount": 2, "seasonsLabel": "2 seasons",
  "why": "…", "newSeason": true, "newSeasonLabel": "Season 3 in 2027",
  "rtScore": 97, "metacriticScore": 86, "imdbScore": 8.7 } ] }
```

`rtScore` (%), `metacriticScore` (/100) and `imdbScore` (/10) are
nullable; omitted ratings are preserved. `newSeason` means a new season
in `badgeYear`; omit `badgeYear` and it defaults to the current
America/New_York year.

## Local development

Prerequisites: Node ≥ 20 and a Postgres database (local or Neon).

```bash
cp .env.example .env   # fill in the values below
npm install
npx prisma migrate dev # or: npm run db:push
npm run db:seed        # seeds the catalog (idempotent)
npm run dev            # http://localhost:3000
```

Scripts: `npm run build`, `npm start`, `npm run typecheck`, `npm test`,
`npm run lint`.

## Environment variables

Set in Vercel (Production) — never commit real values.

| Variable | What |
| --- | --- |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret |
| `AUTH_SECRET` | Auth.js session secret (`openssl rand -base64 32`) |
| `AUTH_URL` | Canonical URL, `https://trackflix-ebon.vercel.app` |
| `AUTH_TRUST_HOST` | `true` behind Vercel's proxy |
| `DATABASE_URL` | Neon Postgres connection string |
| `ADMIN_EMAILS` | Comma-separated admin emails (Admin page + catalog refresh) |
| `CATALOG_ADMIN_TOKEN` | Long random token (≥32 chars, e.g. `openssl rand -hex 32`) the weekly refresh job sends as `Authorization: Bearer …`; unset/short = token auth disabled |

## Google OAuth setup

1. [Google Cloud Console](https://console.cloud.google.com/) → APIs &
   Services → Credentials → **Create OAuth client ID** (Web application).
2. Authorized JavaScript origins:
   - `https://trackflix-ebon.vercel.app`
   - `http://localhost:3000` (for local dev)
3. Authorized redirect URIs:
   - `https://trackflix-ebon.vercel.app/api/auth/callback/google`
   - `http://localhost:3000/api/auth/callback/google` (for local dev)
4. Put the client ID/secret in `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`
   (secret goes straight into Vercel, never into chat or the repo).
5. If the OAuth consent screen is in "Testing" mode, add your users as
   test users — or publish the app so anyone with a Google account can
   sign in.

## Deploy (GitHub Actions → Vercel)

Deployment is CI/CD: **merging to `main` deploys to production.**
`.github/workflows/deploy.yml` runs on every push to `main` (and manually
via workflow_dispatch): checkout → Node 22 → `npm ci` → test / typecheck /
lint → Vercel CLI `pull` + `build --prod` + `deploy --prebuilt --prod`.
The Vercel build command runs `prisma migrate deploy`, seeds the catalog
idempotently, then builds Next.js. Health check: `/api/health`.

GitHub Actions repository secrets required:

| Secret | What |
| --- | --- |
| `VERCEL_TOKEN` | Vercel access token (Account Settings → Tokens) |
| `VERCEL_ORG_ID` | Vercel team id |
| `VERCEL_PROJECT_ID` | Vercel project id |

First-time setup: create the Vercel project from this repo, create the
Neon database and set `DATABASE_URL` plus the env vars above in Vercel,
add the three Actions secrets in GitHub, then merge to `main`.
