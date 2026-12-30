import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { checkCatalogAdmin } from "@/lib/admin-guard";
import { getStateForUser } from "@/lib/state";

export const dynamic = "force-dynamic";

interface CatalogEntry {
  id: string;
  title: string;
  platform: string;
  platformLabel: string;
  genre: string;
  years: string;
  seasonCount: number;
  seasonsLabel: string;
  why: string;
  newSeason2026?: boolean;
  newSeason?: boolean;
  newSeasonLabel?: string | null;
}

const PLATFORMS = ["netflix", "prime", "max", "apple", "disney", "starz"];

function validEntry(e: unknown): e is CatalogEntry {
  if (typeof e !== "object" || e === null) return false;
  const x = e as Record<string, unknown>;
  return (
    typeof x.id === "string" &&
    /^[a-z0-9][a-z0-9-]*$/.test(x.id) &&
    typeof x.title === "string" &&
    x.title.length > 0 &&
    typeof x.platform === "string" &&
    PLATFORMS.includes(x.platform) &&
    typeof x.platformLabel === "string" &&
    typeof x.genre === "string" &&
    typeof x.years === "string" &&
    typeof x.seasonCount === "number" &&
    Number.isInteger(x.seasonCount) &&
    x.seasonCount >= 1 &&
    typeof x.seasonsLabel === "string" &&
    typeof x.why === "string"
  );
}

/**
 * Admin-only catalog refresh — catalog updates with NO code change/redeploy.
 * Auth: `Authorization: Bearer <CATALOG_ADMIN_TOKEN>` (refresh job) OR a
 * signed-in ADMIN_EMAILS user. The job POSTs
 * { series: [...], badgeYear?: number }; entries are upserted into the
 * shared catalog in the database. Series are NEVER removed and user
 * marks / reviews are NEVER touched. No public access.
 *
 * POST with no series array is a no-op (returns ok + refreshed: 0).
 */
export async function POST(req: Request) {
  const { ok, userId } = await checkCatalogAdmin(req);
  if (!ok) {
    return NextResponse.json({ error: "Admins only" }, { status: 403 });
  }

  let body: { series?: unknown; badgeYear?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const entries = Array.isArray(body.series) ? body.series : [];
  if (entries.length === 0) {
    return NextResponse.json({
      ok: true,
      refreshed: 0,
      note: "No catalog payload supplied.",
      ...(userId ? { state: await getStateForUser(userId) } : {}),
    });
  }
  if (!entries.every(validEntry)) {
    return NextResponse.json(
      { error: "Invalid catalog entry" },
      { status: 400 },
    );
  }

  const maxOrder = await prisma.series.aggregate({ _max: { sortOrder: true } });
  let nextOrder = (maxOrder._max.sortOrder ?? -1) + 1;

  for (const e of entries as CatalogEntry[]) {
    const data = {
      title: e.title,
      platform: e.platform,
      platformLabel: e.platformLabel,
      genre: e.genre,
      years: e.years,
      seasonCount: e.seasonCount,
      seasonsLabel: e.seasonsLabel,
      why: e.why,
      newSeason: e.newSeason ?? e.newSeason2026 ?? false,
      newSeasonLabel: e.newSeasonLabel ?? null,
    };
    const existing = await prisma.series.findUnique({ where: { id: e.id } });
    if (existing) {
      await prisma.series.update({ where: { id: e.id }, data });
    } else {
      await prisma.series.create({
        data: { id: e.id, ...data, sortOrder: nextOrder++ },
      });
    }
  }

  const badgeYear =
    typeof body.badgeYear === "number" && Number.isInteger(body.badgeYear)
      ? body.badgeYear
      : undefined;
  await prisma.catalogMeta.upsert({
    where: { id: 1 },
    update: { lastRefreshedAt: new Date(), ...(badgeYear ? { badgeYear } : {}) },
    create: { id: 1, lastRefreshedAt: new Date(), badgeYear: badgeYear ?? new Date().getFullYear() },
  });

  return NextResponse.json({
    ok: true,
    refreshed: entries.length,
    ...(userId ? { state: await getStateForUser(userId) } : {}),
  });
}
