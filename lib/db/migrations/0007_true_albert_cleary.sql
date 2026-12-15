ALTER TABLE "moderation_actions" ADD COLUMN "hidden_by" text;
--> statement-breakpoint
-- Até aqui o único caminho que ocultava um comentário era o worker, então toda
-- linha já carimbada é decisão da IA. Sem este backfill o histórico antigo
-- apareceria como "oculto por ninguém" na tela nova.
UPDATE "moderation_actions" SET "hidden_by" = 'ia' WHERE "hidden_at" IS NOT NULL;
