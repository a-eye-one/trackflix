import { PrismaClient } from "@prisma/client";
import catalog from "./catalog.json";

/**
 * Seeds the SHARED catalog (85 series) from catalog.json, captured from
 * the original Trackflix Space on 2026-12-30. Idempotent upsert-only:
 * never removes series, never touches user marks/reviews. Safe to run
 * on every deploy (Render start command does).
 * New users start empty — legacy marks/reviews are NOT seeded here;
 * see scripts/import-legacy.ts.
 */
const prisma = new PrismaClient();

async function main() {
  for (const [index, s] of catalog.series.entries()) {
    const data = {
      title: s.title,
      platform: s.platform,
      platformLabel: s.platformLabel,
      genre: s.genre,
      years: s.years,
      seasonCount: s.seasonCount,
      seasonsLabel: s.seasonsLabel,
      why: s.why,
      newSeason: s.newSeason2026,
      newSeasonLabel: s.newSeasonLabel,
      sortOrder: index,
    };
    const seedUpdate = { ...data, newSeason: undefined, newSeasonLabel: undefined };
    await prisma.series.upsert({
      where: { id: s.id },
      // Ratings and new-season badges are owned by the catalog refresh;
      // seed (runs on every Render boot) must never overwrite them, or
      // refreshed badges revert to catalog.json's stale labels.
      update: seedUpdate,
      create: {
        id: s.id,
        ...data,
        rtScore: (s as { rtScore?: number | null }).rtScore ?? null,
        metacriticScore: (s as { metacriticScore?: number | null }).metacriticScore ?? null,
        imdbScore: (s as { imdbScore?: number | null }).imdbScore ?? null,
      },
    });
  }

  await prisma.catalogMeta.upsert({
    where: { id: 1 },
    // Preserve DB badgeYear (refresh owns rollover); seed must not reset it.
    update: {},
    create: {
      id: 1,
      badgeYear: catalog.badgeYear,
      lastRefreshedAt: new Date(catalog.lastRefreshedAt),
    },
  });

  await prisma.catalogSettings.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1 },
  });

  const count = await prisma.series.count();
  console.log(`Seeded catalog: ${catalog.series.length} entries, ${count} series in DB.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
