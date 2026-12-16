ALTER TABLE "accounts" ADD COLUMN "test_visitor_ids" text[];--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "test_replies" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "test_revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "test_invite_hash" text;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "test_invite_expires" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "test_revision" integer;