CREATE TYPE "public"."intent_mode" AS ENUM('exact', 'ai', 'review', 'any');--> statement-breakpoint
ALTER TABLE "keywords" ADD COLUMN "intent_mode" "intent_mode";--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "intent_mode" "intent_mode";--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "review_phrases" text[] DEFAULT '{}'::text[] NOT NULL;