ALTER TABLE "receipts" ADD COLUMN "upgraded_by_diner_id" integer;--> statement-breakpoint
ALTER TABLE "receipts" ADD COLUMN "explicit_mode" boolean DEFAULT false NOT NULL;