DROP INDEX IF EXISTS "events_meta_event_id_unique";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "events_meta_event_id_unique" ON "events" USING btree ("account_id","meta_event_id");
