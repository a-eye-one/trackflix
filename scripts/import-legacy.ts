import { PrismaClient } from "@prisma/client";
import legacy from "../prisma/legacy-state.json";

/**
 * One-time import of the original single-user Trackflix marks/reviews
 * (prisma/legacy-state.json) into ONE specific user's account.
 *
 * Usage (user must have signed in with Google at least once):
 *   npm run import:legacy -- --email daniel@example.com
 * or set LEGACY_IMPORT_EMAIL in the environment.
 *
 * Idempotent: re-running overwrites that user's marks/reviews for the
 * legacy series with the legacy values. No other user is affected.
 */
const prisma = new PrismaClient();

async function main() {
  const argIndex = process.argv.indexOf("--email");
  const email =
    (argIndex >= 0 ? process.argv[argIndex + 1] : undefined) ??
    process.env.LEGACY_IMPORT_EMAIL;
  if (!email) {
    console.error("Usage: npm run import:legacy -- --email someone@example.com");
    process.exit(1);
  }

  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
  });
  if (!user) {
    console.error(
      `No user with email ${email}. They must sign in with Google once first.`,
    );
    process.exit(1);
  }

  const statusById = new Map<string, string>();
  for (const id of legacy.watchedIds) statusById.set(id, "watched");
  for (const id of legacy.watchingIds) statusById.set(id, "watching");
  for (const id of legacy.dislikedIds) statusById.set(id, "disliked");
  const through = legacy.watchedThroughSeason as Record<string, number>;

  const markedIds = new Set([...statusById.keys(), ...Object.keys(through)]);
  for (const seriesId of markedIds) {
    const data = {
      status: statusById.get(seriesId) ?? null,
      watchedThroughSeason: through[seriesId] ?? null,
    };
    await prisma.userSeries.upsert({
      where: { userId_seriesId: { userId: user.id, seriesId } },
      update: data,
      create: { userId: user.id, seriesId, ...data },
    });
  }

  const reviews = legacy.reviews as Record<
    string,
    { rating: number | null; comment: string }
  >;
  for (const [seriesId, review] of Object.entries(reviews)) {
    await prisma.review.upsert({
      where: { userId_seriesId: { userId: user.id, seriesId } },
      update: review,
      create: { userId: user.id, seriesId, ...review },
    });
  }

  console.log(
    `Imported legacy state for ${email}: ${markedIds.size} marked series ` +
      `(${legacy.watchedIds.length} watched, ${legacy.watchingIds.length} watching, ` +
      `${legacy.dislikedIds.length} disliked), ${Object.keys(reviews).length} reviews.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
