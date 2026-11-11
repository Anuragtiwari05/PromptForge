CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"ip_hash" text NOT NULL,
	"status" text DEFAULT 'collecting' NOT NULL,
	"original_input" text NOT NULL,
	"context_text" text,
	"detected_language" jsonb,
	"understood_goal" text,
	"task_type" text,
	"target" text,
	"clarify_round" integer DEFAULT 0 NOT NULL,
	"messages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"assumptions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sessions_ip_hash_created_at_idx" ON "sessions" USING btree ("ip_hash","created_at");