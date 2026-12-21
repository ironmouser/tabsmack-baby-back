CREATE TABLE "feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rating" smallint NOT NULL,
	"comment" varchar(500),
	"source" varchar(32) NOT NULL,
	"locale" varchar(8) NOT NULL,
	"theme" varchar(16) NOT NULL,
	"user_agent" varchar(256),
	"table_id" varchar(64),
	"ip_hash" varchar(64) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feedback_rating_check" CHECK ("feedback"."rating" >= 1 AND "feedback"."rating" <= 5)
);
--> statement-breakpoint
CREATE INDEX "feedback_created_at_idx" ON "feedback" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "feedback_ip_hash_idx" ON "feedback" USING btree ("ip_hash");