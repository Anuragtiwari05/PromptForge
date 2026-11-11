ALTER TABLE "sessions" ADD COLUMN "pet" jsonb;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "versions" jsonb DEFAULT '[]'::jsonb NOT NULL;