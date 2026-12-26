CREATE TABLE "invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"role" text NOT NULL,
	"created_by" uuid NOT NULL,
	"hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "invites_email_unique" UNIQUE("email"),
	CONSTRAINT "invites_hash_unique" UNIQUE("hash")
);
--> statement-breakpoint
ALTER TABLE "read_keys" ADD COLUMN "created_by" uuid;--> statement-breakpoint
-- Com uma pessoa só no painel, as chaves são dela.
UPDATE "read_keys" SET "created_by" = "users"."id" FROM "users" WHERE (SELECT count(*) FROM "users") = 1;--> statement-breakpoint
-- Quem já tinha acesso administra. Sem valor padrão, um cadastro novo precisa dizer o papel.
ALTER TABLE "users" ADD COLUMN "role" text DEFAULT 'admin' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "role" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "read_keys" ADD CONSTRAINT "read_keys_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;