CREATE TABLE "moderated_media" (
	"media_id" text PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moderation_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"media_id" text NOT NULL,
	"comment_id" text NOT NULL,
	"from_username" text,
	"comment_text" text,
	"verdict" text NOT NULL,
	"hidden_at" timestamp with time zone,
	"undone_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "moderation_actions_comment_id_unique" UNIQUE("comment_id")
);
--> statement-breakpoint
ALTER TABLE "moderated_media" ADD CONSTRAINT "moderated_media_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "moderated_media_account_enabled" ON "moderated_media" USING btree ("account_id") WHERE enabled = true;--> statement-breakpoint
CREATE INDEX "moderation_actions_account_created" ON "moderation_actions" USING btree ("account_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "moderation_actions_media_created" ON "moderation_actions" USING btree ("media_id","created_at" DESC NULLS LAST);
