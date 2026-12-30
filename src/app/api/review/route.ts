import { prisma } from "@/lib/db";
import { badRequest, requireUserId, stateResponse } from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * Per-user review: rating (integer 1-10) and/or comment (<= 500 chars).
 * rating null + empty comment deletes the review.
 */
export async function POST(req: Request) {
  const auth = await requireUserId();
  if ("response" in auth) return auth.response;
  const userId = auth.userId;

  let body: { seriesId?: unknown; rating?: unknown; comment?: unknown };
  try {
    body = await req.json();
  } catch {
    return badRequest("Invalid JSON");
  }
  const seriesId = typeof body.seriesId === "string" ? body.seriesId : "";
  if (!seriesId) return badRequest("seriesId is required");

  const rating =
    body.rating === null || body.rating === undefined ? null : body.rating;
  if (
    rating !== null &&
    (typeof rating !== "number" ||
      !Number.isInteger(rating) ||
      rating < 1 ||
      rating > 10)
  ) {
    return badRequest("rating must be an integer 1-10 or null");
  }
  const comment = typeof body.comment === "string" ? body.comment.trim() : "";
  if (comment.length > 500) return badRequest("comment must be <= 500 chars");

  const series = await prisma.series.findUnique({ where: { id: seriesId } });
  if (!series) return badRequest("Unknown series");

  if (rating === null && comment === "") {
    await prisma.review.deleteMany({ where: { userId, seriesId } });
  } else {
    await prisma.review.upsert({
      where: { userId_seriesId: { userId, seriesId } },
      update: { rating, comment },
      create: { userId, seriesId, rating, comment },
    });
  }

  return stateResponse(userId);
}
