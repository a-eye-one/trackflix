CREATE TABLE "catalog_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "min_rotten_tomatoes" INTEGER NOT NULL DEFAULT 85,
    "min_metacritic" INTEGER NOT NULL DEFAULT 75,
    "min_imdb" DOUBLE PRECISION NOT NULL DEFAULT 7.8,
    "min_imdb_votes" INTEGER NOT NULL DEFAULT 10000,
    "require_signals" INTEGER NOT NULL DEFAULT 2,
    "min_year" INTEGER DEFAULT 2000,
    "enabled_services" TEXT[] NOT NULL DEFAULT ARRAY['netflix','prime','max','apple','disney','starz'],
    "include_animation" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" TEXT,
    CONSTRAINT "catalog_settings_pkey" PRIMARY KEY ("id")
);
INSERT INTO "catalog_settings" ("id") VALUES (1) ON CONFLICT ("id") DO NOTHING;
