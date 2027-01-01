import { prisma } from "@/lib/db";
import { badRequest, requireUserId, stateResponse } from "@/lib/api";
import type { Status } from "@/lib/logic";

export const dynamic = "force-dynamic";

type Action = "toggleWatched" | "toggleDisliked" | "setSeason" | "watchNow" | "stopWatching";

/**
 * Per-user mark mutations. The user id always comes from the session;
 * any user id in the request body is ignored.
 *
 * Semantics (matching the original Trackflix Space):
 * - Watched / Didn't Like are toggles.
 * - watchedThroughSeason is independent: setting a season marks the
 *   series Watched unless it is currently Watching; clearing the season
 *   keeps the status mark.
 * - Watch Now moves the series to Watching.
 */
export async function POST(req: Request) {
  const auth = await requireUserId();
  if ("response" in auth) return auth.response;
  const userId = auth.userId;

  let body: { seriesId?: unknown; action?: unknown; season?: unknown };
  try {
    body = await req.json();
  } catch {
    return badRequest("Invalid JSON");
  }
  const seriesId = typeof body.seriesId === "string" ? body.seriesId : "";
  const action = body.action as Action;
  if (!seriesId) return badRequest("seriesId is required");
  if (!["toggleWatched", "toggleDisliked", "setSeason", "watchNow", "stopWatching"].includes(action)) {
    return badRequest("Unknown action");
  }

  const series = await prisma.series.findUnique({ where: { id: seriesId } });
  if (!series) return badRequest("Unknown series");

  const existing = await prisma.userSeries.findUnique({
    where: { userId_seriesId: { userId, seriesId } },
  });
  let status: Status = (existing?.status as Status) ?? null;
  let through: number | null = existing?.watchedThroughSeason ?? null;

  switch (action) {
    case "toggleWatched":
      if (status === "watched") {
        status = null;
      } else {
        status = "watched";
        if (through === null) through = series.seasonCount;
      }
      break;
    case "toggleDisliked":
      status = status === "disliked" ? null : "disliked";
      break;
    case "watchNow":
      status = "watching";
      break;
    case "stopWatching":
      status = null;
      break;
    case "setSeason": {
      const season = body.season;
      if (season === null) {
        through = null; // clearing keeps the status mark
      } else if (
        typeof season === "number" &&
        Number.isInteger(season) &&
        season >= 1 &&
        season <= series.seasonCount
      ) {
        through = season;
        if (status !== "watching") status = "watched";
      } else {
        return badRequest("season out of range");
      }
      break;
    }
  }

  if (status === null && through === null) {
    await prisma.userSeries.deleteMany({ where: { userId, seriesId } });
  } else {
    await prisma.userSeries.upsert({
      where: { userId_seriesId: { userId, seriesId } },
      update: { status, watchedThroughSeason: through },
      create: { userId, seriesId, status, watchedThroughSeason: through },
    });
  }

  return stateResponse(userId);
}
