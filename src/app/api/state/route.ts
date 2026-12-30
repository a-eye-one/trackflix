import { requireUserId, stateResponse } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireUserId();
  if ("response" in auth) return auth.response;
  return stateResponse(auth.userId);
}
