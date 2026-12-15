CREATE TABLE "ig_media" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"permalink" text NOT NULL,
	"shortcode" text NOT NULL,
	"media_type" text,
	"caption" text,
	"posted_at" timestamp with time zone,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "keywords_account_term_unique";--> statement-breakpoint
ALTER TABLE "keywords" ADD COLUMN "media_id" text;--> statement-breakpoint
ALTER TABLE "ig_media" ADD CONSTRAINT "ig_media_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ig_media_account_shortcode" ON "ig_media" USING btree ("account_id","shortcode");--> statement-breakpoint
CREATE INDEX "ig_media_account_posted" ON "ig_media" USING btree ("account_id","posted_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "keywords_account_term_media_unique" ON "keywords" USING btree ("account_id","primary_term",coalesce(media_id, ''));
