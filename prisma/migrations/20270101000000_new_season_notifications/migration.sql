-- New-season notifications: per-user dedupe rows + web push subscriptions.
CREATE TABLE "new_season_notifications" (
    "user_id" TEXT NOT NULL,
    "series_id" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'pending',
    "pushed_at" TIMESTAMP(3),
    "seen_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "new_season_notifications_pkey" PRIMARY KEY ("user_id","series_id","season")
);
CREATE INDEX "new_season_notifications_user_id_state_idx" ON "new_season_notifications"("user_id", "state");
ALTER TABLE "new_season_notifications" ADD CONSTRAINT "new_season_notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "new_season_notifications" ADD CONSTRAINT "new_season_notifications_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "series"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "push_subscriptions" (
    "endpoint" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("endpoint")
);
CREATE INDEX "push_subscriptions_user_id_idx" ON "push_subscriptions"("user_id");
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
