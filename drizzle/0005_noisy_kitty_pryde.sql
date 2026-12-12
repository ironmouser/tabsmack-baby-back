CREATE TYPE "public"."table_tier" AS ENUM('free', 'text_upgrade', 'audio_upgrade');--> statement-breakpoint
CREATE TABLE "affiliate_clicks" (
	"id" serial PRIMARY KEY NOT NULL,
	"receipt_id" integer NOT NULL,
	"card_type" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "receipts" ADD COLUMN "tier" "table_tier" DEFAULT 'free' NOT NULL;--> statement-breakpoint
ALTER TABLE "receipts" ADD COLUMN "selected_persona" text DEFAULT 'east_coast' NOT NULL;--> statement-breakpoint
ALTER TABLE "receipts" ADD COLUMN "stripe_payment_intent_id" text;--> statement-breakpoint
ALTER TABLE "receipts" ADD COLUMN "roast_script" text;--> statement-breakpoint
ALTER TABLE "receipts" ADD COLUMN "roast_audio_url" text;--> statement-breakpoint
ALTER TABLE "receipts" ADD COLUMN "superlatives_json" jsonb;--> statement-breakpoint
ALTER TABLE "receipts" ADD COLUMN "upgraded_by_name" text;--> statement-breakpoint
ALTER TABLE "affiliate_clicks" ADD CONSTRAINT "affiliate_clicks_receipt_id_receipts_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."receipts"("id") ON DELETE cascade ON UPDATE no action;