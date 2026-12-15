ALTER TABLE "events" ADD COLUMN "decision_reason" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "decision_signals" jsonb;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "force_requested" boolean;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "intent_guard_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "conversation_window_h" integer DEFAULT 24 NOT NULL;--> statement-breakpoint
CREATE INDEX "dedup_sends_user_keyword" ON "dedup_sends" USING btree ("account_id","from_ig_user_id","keyword_id");--> statement-breakpoint
CREATE INDEX "events_dm_message_id" ON "events" USING btree ("meta_dm_message_id") WHERE meta_dm_message_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX "events_echo_lookup" ON "events" USING btree ("account_id","meta_object_id","event_type","status","received_at" DESC NULLS LAST);
