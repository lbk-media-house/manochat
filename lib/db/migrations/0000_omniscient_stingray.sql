CREATE TABLE IF NOT EXISTS "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ig_user_id" text NOT NULL,
	"ig_username" text NOT NULL,
	"ig_access_token" text NOT NULL,
	"token_expires_at" timestamp with time zone,
	"meta_app_id" text NOT NULL,
	"webhook_verify_token" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_ig_user_id_unique" UNIQUE("ig_user_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "dedup_sends" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"from_ig_user_id" text NOT NULL,
	"meta_object_id" text NOT NULL,
	"keyword_id" uuid NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"event_type" text NOT NULL,
	"meta_event_id" text,
	"meta_object_id" text,
	"from_ig_user_id" text NOT NULL,
	"from_username" text,
	"raw_text" text,
	"matched_keyword_id" uuid,
	"status" text NOT NULL,
	"status_detail" text,
	"dm_sent_at" timestamp with time zone,
	"reply_sent_at" timestamp with time zone,
	"meta_dm_message_id" text,
	"raw_payload" jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "keywords" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"primary_term" text NOT NULL,
	"variations" text[] DEFAULT '{}'::text[] NOT NULL,
	"dm_message" text NOT NULL,
	"reply_text" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"fuzzy_enabled" boolean DEFAULT true NOT NULL,
	"times_sent" integer DEFAULT 0 NOT NULL,
	"last_sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "settings" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"global_user_cooldown_h" integer,
	"default_reply_text" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "dedup_sends" ADD CONSTRAINT "dedup_sends_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "dedup_sends" ADD CONSTRAINT "dedup_sends_keyword_id_keywords_id_fk" FOREIGN KEY ("keyword_id") REFERENCES "public"."keywords"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "events" ADD CONSTRAINT "events_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "events" ADD CONSTRAINT "events_matched_keyword_id_keywords_id_fk" FOREIGN KEY ("matched_keyword_id") REFERENCES "public"."keywords"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keywords" ADD CONSTRAINT "keywords_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "settings" ADD CONSTRAINT "settings_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "dedup_sends_unique" ON "dedup_sends" USING btree ("account_id","from_ig_user_id","meta_object_id","keyword_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "dedup_sends_user_recent" ON "dedup_sends" USING btree ("account_id","from_ig_user_id","sent_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "events_meta_event_id_unique" ON "events" USING btree ("account_id","meta_event_id") WHERE meta_event_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "events_account_received" ON "events" USING btree ("account_id","received_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "events_status" ON "events" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "events_keyword" ON "events" USING btree ("matched_keyword_id") WHERE matched_keyword_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "keywords_account_term_unique" ON "keywords" USING btree ("account_id","primary_term");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "keywords_variations_gin" ON "keywords" USING gin ("variations");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "keywords_account_active" ON "keywords" USING btree ("account_id") WHERE is_active = true;
