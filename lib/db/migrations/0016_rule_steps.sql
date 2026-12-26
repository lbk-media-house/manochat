ALTER TABLE "events" ADD COLUMN "step" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "tapped_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "second_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "step_message_ids" text[];--> statement-breakpoint
ALTER TABLE "keywords" ADD COLUMN "opening_message" text;--> statement-breakpoint
ALTER TABLE "keywords" ADD COLUMN "opening_button" text;--> statement-breakpoint
ALTER TABLE "keywords" ADD COLUMN "follow_message" text;--> statement-breakpoint
ALTER TABLE "keywords" ADD COLUMN "follow_button" text;--> statement-breakpoint
ALTER TABLE "keywords" ADD COLUMN "second_message" text;--> statement-breakpoint
ALTER TABLE "keywords" ADD COLUMN "second_delay_min" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "events_step_messages" ON "events" USING gin ("step_message_ids") WHERE step_message_ids IS NOT NULL;--> statement-breakpoint
CREATE INDEX "events_open_step" ON "events" USING btree ("account_id","from_ig_user_id") WHERE step IS NOT NULL AND dm_sent_at IS NULL;