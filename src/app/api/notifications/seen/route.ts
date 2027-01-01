import { requireUserId, stateResponse } from "@/lib/api";
import { markNotificationsSeen } from "@/lib/notifications";

export const dynamic = "force-dynamic";

/** Closing the first-open popup marks those seasons seen (no repeats). */
export async function POST(req: Request) {
  const auth = await requireUserId();
  if ("response" in auth) return auth.response;
  let body: { items?: unknown } = {};
  try { body = await req.json(); } catch { body = {}; }
  const items = Array.isArray(body.items)
    ? body.items.filter(
        (i): i is { seriesId: string; season: number } =>
          typeof i === "object" && i !== null &&
          typeof (i as { seriesId?: unknown }).seriesId === "string" &&
          Number.isInteger((i as { season?: unknown }).season),
      )
    : [];
  if (items.length) {
    await markNotificationsSeen(auth.userId, items).catch(() => {});
  }
  return stateResponse(auth.userId);
}
