ALTER TABLE "moderation_actions" DROP CONSTRAINT "moderation_actions_comment_id_unique";--> statement-breakpoint
ALTER TABLE "ig_media" DROP CONSTRAINT "ig_media_pkey";--> statement-breakpoint
ALTER TABLE "moderated_media" DROP CONSTRAINT "moderated_media_pkey";--> statement-breakpoint
ALTER TABLE "ig_media" ADD CONSTRAINT "ig_media_account_id_id_pk" PRIMARY KEY("account_id","id");--> statement-breakpoint
ALTER TABLE "moderated_media" ADD CONSTRAINT "moderated_media_account_id_media_id_pk" PRIMARY KEY("account_id","media_id");--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "validated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_account_comment_unique" UNIQUE("account_id","comment_id");
