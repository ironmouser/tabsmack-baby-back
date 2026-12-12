CREATE TABLE "banter_reactions" (
	"id" serial PRIMARY KEY NOT NULL,
	"banter_event_id" integer NOT NULL,
	"diner_id" integer NOT NULL,
	"emoji" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "banter_reactions" ADD CONSTRAINT "banter_reactions_banter_event_id_banter_events_id_fk" FOREIGN KEY ("banter_event_id") REFERENCES "public"."banter_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "banter_reactions" ADD CONSTRAINT "banter_reactions_diner_id_receipt_diners_id_fk" FOREIGN KEY ("diner_id") REFERENCES "public"."receipt_diners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "banter_reactions_event_diner_emoji_idx" ON "banter_reactions" USING btree ("banter_event_id","diner_id","emoji");