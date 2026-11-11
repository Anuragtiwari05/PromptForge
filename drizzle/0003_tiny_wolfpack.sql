ALTER TABLE "shared_prompts" ADD COLUMN "delete_token_hash" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "shared_prompts" ADD COLUMN "ip_hash" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX "shared_prompts_ip_hash_created_at_idx" ON "shared_prompts" USING btree ("ip_hash","created_at");