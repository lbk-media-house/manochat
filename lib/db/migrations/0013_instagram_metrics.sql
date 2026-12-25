CREATE TABLE "account_days" (
	"account_id" uuid NOT NULL,
	"day" date NOT NULL,
	"followers" bigint,
	"new_followers" bigint,
	CONSTRAINT "account_days_account_id_day_pk" PRIMARY KEY("account_id","day")
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "metrics_allowed" boolean;--> statement-breakpoint
ALTER TABLE "ig_media" ADD COLUMN "views" bigint;--> statement-breakpoint
ALTER TABLE "ig_media" ADD COLUMN "reach" bigint;--> statement-breakpoint
ALTER TABLE "ig_media" ADD COLUMN "likes" bigint;--> statement-breakpoint
ALTER TABLE "ig_media" ADD COLUMN "comments" bigint;--> statement-breakpoint
ALTER TABLE "ig_media" ADD COLUMN "saved" bigint;--> statement-breakpoint
ALTER TABLE "ig_media" ADD COLUMN "shares" bigint;--> statement-breakpoint
ALTER TABLE "ig_media" ADD COLUMN "metrics_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "account_days" ADD CONSTRAINT "account_days_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;