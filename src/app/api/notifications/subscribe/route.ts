import { NextResponse } from "next/server";
import { requireUserId } from "@/lib/api";
import { prisma } from "@/lib/db";
import { pushConfigured } from "@/lib/notifications";

export const dynamic = "force-dynamic";

/** Store this device's Web Push subscription for the signed-in user. */
export async function POST(req: Request) {
  const auth = await requireUserId();
  if ("response" in auth) return auth.response;
  if (!pushConfigured()) {
    return NextResponse.json(
      { error: "Push is not configured on the server yet" },
      { status: 503 },
    );
  }
  let body: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } = {};
  try { body = await req.json(); } catch { body = {}; }
  const endpoint = typeof body.endpoint === "string" ? body.endpoint : "";
  const p256dh = typeof body.keys?.p256dh === "string" ? body.keys.p256dh : "";
  const authKey = typeof body.keys?.auth === "string" ? body.keys.auth : "";
  if (!endpoint.startsWith("https://") || !p256dh || !authKey) {
    return NextResponse.json({ error: "Invalid subscription" }, { status: 400 });
  }
  try {
    await prisma.pushSubscription.upsert({
      where: { endpoint },
      create: { endpoint, userId: auth.userId, p256dh, auth: authKey },
      update: { userId: auth.userId, p256dh, auth: authKey },
    });
  } catch {
    return NextResponse.json({ error: "Push storage not ready yet" }, { status: 503 });
  }
  return NextResponse.json({ ok: true });
}

/** Remove this device's Web Push subscription for the signed-in user. */
export async function DELETE(req: Request) {
  const auth = await requireUserId();
  if ("response" in auth) return auth.response;
  let body: { endpoint?: unknown } = {};
  try { body = await req.json(); } catch { body = {}; }
  const endpoint = typeof body.endpoint === "string" ? body.endpoint : "";
  if (!endpoint.startsWith("https://")) {
    return NextResponse.json({ error: "Invalid subscription" }, { status: 400 });
  }
  try {
    await prisma.pushSubscription.deleteMany({
      where: { endpoint, userId: auth.userId },
    });
  } catch {
    return NextResponse.json({ error: "Push storage not ready yet" }, { status: 503 });
  }
  return NextResponse.json({ ok: true });
}
