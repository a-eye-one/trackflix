import { prisma } from "@/lib/db";
import { requireUserId, stateResponse } from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * "Clear all marks and start over" — per user, marks only.
 * Reviews are kept (matching the original Space wording).
 */
export async function POST() {
  const auth = await requireUserId();
  if ("response" in auth) return auth.response;
  await prisma.userSeries.deleteMany({ where: { userId: auth.userId } });
  return stateResponse(auth.userId);
}
