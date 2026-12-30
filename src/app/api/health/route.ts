import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Render health check target. */
export function GET() {
  return NextResponse.json({ ok: true, service: "trackflix" });
}
