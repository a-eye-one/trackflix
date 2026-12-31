import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { checkCatalogAdmin } from "@/lib/admin-guard";
import { currentBadgeYear } from "@/lib/logic";

export const dynamic = "force-dynamic";

/**
 * Admin-only current catalog for the refresh job to diff against before
 * POSTing /api/admin/refresh. Same auth: Bearer CATALOG_ADMIN_TOKEN or a
 * signed-in ADMIN_EMAILS user. No public access, no user data.
 */
export async function GET(req: Request) {
  const { ok } = await checkCatalogAdmin(req);
  if (!ok) {
    return NextResponse.json({ error: "Admins only" }, { status: 403 });
  }

  const [series, meta] = await Promise.all([
    prisma.series.findMany({
      orderBy: [{ sortOrder: "asc" }, { title: "asc" }],
      select: {
        id: true,
        title: true,
        platform: true,
        platformLabel: true,
        genre: true,
        years: true,
        seasonCount: true,
        seasonsLabel: true,
        why: true,
        newSeason: true,
        newSeasonLabel: true,
        rtScore: true,
        metacriticScore: true,
        imdbScore: true,
      },
    }),
    prisma.catalogMeta.findUnique({ where: { id: 1 } }),
  ]);

  return NextResponse.json({
    ok: true,
    count: series.length,
    badgeYear: meta?.badgeYear ?? null,
    currentBadgeYear: currentBadgeYear(),
    lastRefreshedAt: meta?.lastRefreshedAt?.toISOString() ?? null,
    series,
  });
}
