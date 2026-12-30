-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "google_subject" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "image" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "series" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "platform_label" TEXT NOT NULL,
    "genre" TEXT NOT NULL,
    "years" TEXT NOT NULL,
    "season_count" INTEGER NOT NULL,
    "seasons_label" TEXT NOT NULL,
    "why" TEXT NOT NULL,
    "new_season" BOOLEAN NOT NULL DEFAULT false,
    "new_season_label" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "series_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_series" (
    "user_id" TEXT NOT NULL,
    "series_id" TEXT NOT NULL,
    "status" TEXT,
    "watched_through_season" INTEGER,

    CONSTRAINT "user_series_pkey" PRIMARY KEY ("user_id","series_id")
);

-- CreateTable
CREATE TABLE "reviews" (
    "user_id" TEXT NOT NULL,
    "series_id" TEXT NOT NULL,
    "rating" INTEGER,
    "comment" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("user_id","series_id")
);

-- CreateTable
CREATE TABLE "catalog_meta" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "badge_year" INTEGER NOT NULL DEFAULT 2026,
    "last_refreshed_at" TIMESTAMP(3),

    CONSTRAINT "catalog_meta_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_google_subject_key" ON "users"("google_subject");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "series_platform_idx" ON "series"("platform");

-- CreateIndex
CREATE INDEX "user_series_user_id_status_idx" ON "user_series"("user_id", "status");

-- AddForeignKey
ALTER TABLE "user_series" ADD CONSTRAINT "user_series_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_series" ADD CONSTRAINT "user_series_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "series"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "series"("id") ON DELETE CASCADE ON UPDATE CASCADE;
