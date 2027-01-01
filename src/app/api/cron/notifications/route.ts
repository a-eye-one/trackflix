import { NextResponse } from "next/server";
import { sendDuePushes } from "@/lib/notifications";

export const dynamic = "force-dynamic";

/**
 * Daily push check (Vercel Cron, see vercel.json). Vercel sends
 * `Authorization: Bearer <CRON_SECRET>` when CRON_SECRET is set;
 * CATALOG_ADMIN_TOKEN is also accepted for manual runs. Fails closed
 * when neither env var is set.
 */
export async function GET(req: Request) {
  const secrets = [process.env.CRON_SECRET, process.env.CATALOG_ADMIN_TOKEN]
    .filter((s): s is string => Boolean(s));
  const header = req.headers.get("authorization") ?? "";
  if (!secrets.length || !secrets.some((s) => header === `Bearer ${s}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await sendDuePushes();
  return NextResponse.json({ ok: true, ...result });
}
