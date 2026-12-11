ALTER TYPE "public"."banter_event_type" ADD VALUE 'collections_notice';--> statement-breakpoint
ALTER TABLE "receipt_diners" ADD COLUMN "collections_notified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "receipt_diners" ADD COLUMN "collections_session_id" text;