CREATE TYPE "public"."roast_status" AS ENUM('generating', 'ready', 'failed');--> statement-breakpoint
CREATE TYPE "public"."roast_tier" AS ENUM('text', 'audio');--> statement-breakpoint
CREATE TABLE "roasts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" integer NOT NULL,
	"round_number" integer NOT NULL,
	"persona_id" text NOT NULL,
	"tier" "roast_tier" NOT NULL,
	"unlocked_by" text NOT NULL,
	"unlocked_by_diner_id" integer,
	"status" "roast_status" DEFAULT 'generating' NOT NULL,
	"script" text,
	"audio_url" text,
	"alignment_json" jsonb,
	"superlatives_json" jsonb,
	"error_message" text,
	"explicit_mode" boolean DEFAULT false NOT NULL,
	"smack_level" integer DEFAULT 2 NOT NULL,
	"locale" text DEFAULT 'en' NOT NULL,
	"stripe_payment_intent_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "roasts" ADD CONSTRAINT "roasts_session_id_receipts_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "roasts_session_round_idx" ON "roasts" USING btree ("session_id","round_number");--> statement-breakpoint
CREATE INDEX "roasts_session_id_idx" ON "roasts" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "roasts_stripe_payment_intent_id_idx" ON "roasts" USING btree ("stripe_payment_intent_id");
--> statement-breakpoint
INSERT INTO "roasts" (
	"session_id",
	"round_number",
	"persona_id",
	"tier",
	"unlocked_by",
	"unlocked_by_diner_id",
	"status",
	"script",
	"audio_url",
	"alignment_json",
	"superlatives_json",
	"explicit_mode",
	"smack_level",
	"locale",
	"stripe_payment_intent_id",
	"created_at",
	"updated_at"
)
SELECT
	r."id",
	1,
	COALESCE(r."selected_persona", 'east_coast'),
	CASE
		WHEN r."tier" = 'audio_upgrade' THEN 'audio'::"public"."roast_tier"
		ELSE 'text'::"public"."roast_tier"
	END,
	COALESCE(r."upgraded_by_name", 'Host'),
	r."upgraded_by_diner_id",
	CASE
		WHEN r."roast_script" IS NOT NULL THEN 'ready'::"public"."roast_status"
		ELSE 'generating'::"public"."roast_status"
	END,
	r."roast_script",
	r."roast_audio_url",
	r."roast_alignment_json",
	r."superlatives_json",
	r."explicit_mode",
	r."smack_level",
	r."locale",
	r."stripe_payment_intent_id",
	r."created_at",
	r."created_at"
FROM "receipts" r
WHERE r."tier" <> 'free'
ON CONFLICT ("session_id", "round_number") DO NOTHING;
