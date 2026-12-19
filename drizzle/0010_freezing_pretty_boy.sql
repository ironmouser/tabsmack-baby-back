CREATE TABLE "recent_roast_angles" (
	"id" serial PRIMARY KEY NOT NULL,
	"language" text NOT NULL,
	"angle" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "recent_roast_angles_language_created_at_idx" ON "recent_roast_angles" USING btree ("language","created_at");