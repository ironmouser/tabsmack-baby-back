ALTER TABLE "receipts" ADD COLUMN "roast_alignment_json" jsonb;--> statement-breakpoint
ALTER TABLE "receipts" ADD COLUMN "reel_audio_cache_json" jsonb;--> statement-breakpoint
ALTER TABLE "receipts" ADD COLUMN "roast_reel_url" text;--> statement-breakpoint
ALTER TABLE "receipts" ADD COLUMN "roast_reel_cache_key" text;--> statement-breakpoint
ALTER TABLE "receipts" ADD COLUMN "roast_reel_created_by" text;--> statement-breakpoint
ALTER TABLE "receipts" ADD COLUMN "roast_reel_created_at" timestamp with time zone;