CREATE TABLE "roast_reels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"receipt_id" integer NOT NULL,
	"roast_id" uuid,
	"s3_key" text NOT NULL,
	"video_url" text NOT NULL,
	"cache_key" text NOT NULL,
	"quote_text" text NOT NULL,
	"clap_back_text" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "roast_reels" ADD CONSTRAINT "roast_reels_receipt_id_receipts_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roast_reels" ADD CONSTRAINT "roast_reels_roast_id_roasts_id_fk" FOREIGN KEY ("roast_id") REFERENCES "public"."roasts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "roast_reels_receipt_created_at_idx" ON "roast_reels" USING btree ("receipt_id","created_at");