CREATE TABLE "roast_ammo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" integer NOT NULL,
	"submitted_by_diner_id" integer,
	"target_diner_id" integer,
	"scope" text DEFAULT 'table' NOT NULL,
	"text" varchar(80) NOT NULL,
	"is_anonymous" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "roast_ammo" ADD CONSTRAINT "roast_ammo_session_id_receipts_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roast_ammo" ADD CONSTRAINT "roast_ammo_submitted_by_diner_id_receipt_diners_id_fk" FOREIGN KEY ("submitted_by_diner_id") REFERENCES "public"."receipt_diners"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roast_ammo" ADD CONSTRAINT "roast_ammo_target_diner_id_receipt_diners_id_fk" FOREIGN KEY ("target_diner_id") REFERENCES "public"."receipt_diners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "roast_ammo_session_created_at_idx" ON "roast_ammo" USING btree ("session_id","created_at");