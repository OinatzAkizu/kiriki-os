ALTER TABLE "automations" ADD COLUMN "claimed_slot" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "automations" ADD COLUMN "claimed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "automations" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "dedupe_key" text;--> statement-breakpoint
CREATE UNIQUE INDEX "reports_dedupe" ON "reports" USING btree ("user_id","dedupe_key");