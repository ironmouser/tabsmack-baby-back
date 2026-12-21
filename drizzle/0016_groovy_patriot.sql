ALTER TABLE "banter_events" ADD COLUMN "roast_id" uuid;--> statement-breakpoint
ALTER TABLE "banter_events" ADD CONSTRAINT "banter_events_roast_id_roasts_id_fk" FOREIGN KEY ("roast_id") REFERENCES "public"."roasts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "banter_events_roast_id_idx" ON "banter_events" USING btree ("roast_id");
--> statement-breakpoint
UPDATE "banter_events" b
SET "roast_id" = r."id"
FROM "roasts" r
WHERE b."receipt_id" = r."session_id"
  AND r."round_number" = 1
  AND b."roast_id" IS NULL
  AND b."type" IN ('table_roast', 'clap_back', 'mic_drop');
