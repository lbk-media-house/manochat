ALTER TABLE "keywords" ADD COLUMN "report_token" uuid;--> statement-breakpoint
ALTER TABLE "keywords" ADD CONSTRAINT "keywords_report_token_unique" UNIQUE("report_token");