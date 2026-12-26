import { loginTypes } from '../ig/login';
import { intentModes } from '../intent/types';
import { pgEnum, pgTable, uuid, text, boolean, integer, bigint, date, timestamp, jsonb, uniqueIndex, unique, primaryKey, index } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const accounts = pgTable('accounts', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  igLogin: text('ig_login', { enum: loginTypes }).notNull().default('instagram'),
  igUserId: text('ig_user_id').notNull().unique(),
  igUsername: text('ig_username').notNull(),
  igAccessToken: text('ig_access_token').notNull(),
  tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true }),
  validatedAt: timestamp('validated_at', { withTimezone: true }),
  // null até a primeira leitura. false indica um token sem a permissão de métricas.
  metricsAllowed: boolean('metrics_allowed'),
  metaAppId: text('meta_app_id').notNull(),
  webhookVerifyToken: text('webhook_verify_token').notNull(),
  // null identifica instalações comuns. Uma lista vazia bloqueia todos os visitantes.
  testVisitorIds: text('test_visitor_ids').array(),
  testReplies: boolean('test_replies').notNull().default(false),
  testSince: timestamp('test_since', { withTimezone: true }),
  testRevision: integer('test_revision').notNull().default(0),
  testInviteHash: text('test_invite_hash'),
  testInviteExpires: timestamp('test_invite_expires', { withTimezone: true }),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

export const roles = ['admin', 'member'] as const;
export type Role = (typeof roles)[number];

export const users = pgTable('users', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: text('name'),
  role: text('role', { enum: roles }).notNull(),
  totpSecret: text('totp_secret'),
  totpEnabled: boolean('totp_enabled').notNull().default(false),
  totpBackupCodes: text('totp_backup_codes').array(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

export const totpSetupPending = pgTable('totp_setup_pending', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  secretEncrypted: text('secret_encrypted').notNull(),
  backupCodesHashed: text('backup_codes_hashed').array().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull()
});

export const invites = pgTable('invites', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  // Um convite por pessoa. Outro convite para o mesmo e-mail invalida o anterior.
  email: text('email').notNull().unique('invites_email_unique'),
  role: text('role', { enum: roles }).notNull(),
  // O convite só vale enquanto quem o criou administrar o painel.
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'cascade' }),
  // SHA-256 do código no endereço.
  hash: text('hash').notNull().unique('invites_hash_unique'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull()
});

export const intentMode = pgEnum('intent_mode', intentModes);

export const keywords = pgTable('keywords', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  primaryTerm: text('primary_term').notNull(),
  variations: text('variations').array().notNull().default(sql`'{}'::text[]`),
  mediaId: text('media_id'),
  dmMessage: text('dm_message').notNull(),
  replyText: text('reply_text'),
  // Etapas opcionais em torno da mensagem principal. null mantém a etapa desligada.
  openingMessage: text('opening_message'),
  openingButton: text('opening_button'),
  followMessage: text('follow_message'),
  followButton: text('follow_button'),
  secondMessage: text('second_message'),
  secondDelayMin: integer('second_delay_min').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  intentMode: intentMode('intent_mode'),
  fuzzyEnabled: boolean('fuzzy_enabled').notNull().default(true),
  // Faz parte do endereço do relatório público. null mantém o relatório fechado.
  reportToken: uuid('report_token').unique('keywords_report_token_unique'),
  timesSent: integer('times_sent').notNull().default(0),
  lastSentAt: timestamp('last_sent_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
}, t => ({
  accountTermMediaUnique: uniqueIndex('keywords_account_term_media_unique')
    .on(t.accountId, t.primaryTerm, sql`coalesce(media_id, '')`),
  variationsGin: index('keywords_variations_gin').using('gin', t.variations),
  accountActive: index('keywords_account_active').on(t.accountId).where(sql`is_active = true`)
}));

export const links = pgTable('links', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  // Sem a regra, o link segue abrindo para quem já recebeu a mensagem.
  keywordId: uuid('keyword_id').references(() => keywords.id, { onDelete: 'set null' }),
  // Ordem do botão na mensagem. null indica um botão retirado da regra.
  position: integer('position'),
  title: text('title').notNull(),
  url: text('url').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, t => ({
  keyword: index('links_keyword').on(t.keywordId)
}));

export const linkSends = pgTable('link_sends', {
  // Faz parte do endereço enviado. Cada botão de cada mensagem tem o seu.
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  linkId: uuid('link_id').notNull().references(() => links.id, { onDelete: 'cascade' }),
  // Agrupa os botões de uma mensagem. Sem chave estrangeira, a contagem continua depois que o evento expira.
  eventId: uuid('event_id').notNull(),
  // Sem data, que ligaria a linha à pessoa em `dedup_sends` depois da limpeza dos eventos.
  delivered: boolean('delivered').notNull().default(false),
  clicks: integer('clicks').notNull().default(0)
}, t => ({
  eventLink: uniqueIndex('link_sends_event_link_unique').on(t.eventId, t.linkId),
  link: index('link_sends_link').on(t.linkId)
}));

export const igMedia = pgTable('ig_media', {
  id: text('id').notNull(),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  permalink: text('permalink').notNull(),
  shortcode: text('shortcode').notNull(),
  mediaType: text('media_type'),
  caption: text('caption'),
  postedAt: timestamp('posted_at', { withTimezone: true }),
  // null significa que a Meta não informou. Zero é um valor.
  views: bigint('views', { mode: 'number' }),
  reach: bigint('reach', { mode: 'number' }),
  likes: bigint('likes', { mode: 'number' }),
  comments: bigint('comments', { mode: 'number' }),
  saved: bigint('saved', { mode: 'number' }),
  shares: bigint('shares', { mode: 'number' }),
  metricsAt: timestamp('metrics_at', { withTimezone: true }),
  syncedAt: timestamp('synced_at', { withTimezone: true }).notNull().defaultNow()
}, t => ({
  // Uma publicação em colaboração pode pertencer a duas contas da instalação.
  pk: primaryKey({ name: 'ig_media_account_id_id_pk', columns: [t.accountId, t.id] }),
  accountShortcode: index('ig_media_account_shortcode').on(t.accountId, t.shortcode),
  accountPosted: index('ig_media_account_posted').on(t.accountId, t.postedAt.desc())
}));

export const accountDays = pgTable('account_days', {
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  day: date('day', { mode: 'string' }).notNull(),
  // Total de seguidores observado no dia.
  followers: bigint('followers', { mode: 'number' }),
  // Quem passou a seguir no dia, sem descontar quem saiu. Não reconstrói o total.
  newFollowers: bigint('new_followers', { mode: 'number' })
}, t => ({
  pk: primaryKey({ name: 'account_days_account_id_day_pk', columns: [t.accountId, t.day] })
}));

export const steps = ['opening', 'follow'] as const;
export type Step = (typeof steps)[number];

export const events = pgTable('events', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  eventType: text('event_type').notNull(),
  testRevision: integer('test_revision'),
  metaEventId: text('meta_event_id'),
  metaObjectId: text('meta_object_id'),
  fromIgUserId: text('from_ig_user_id').notNull(),
  fromUsername: text('from_username'),
  rawText: text('raw_text'),
  matchedKeywordId: uuid('matched_keyword_id').references(() => keywords.id, { onDelete: 'set null' }),
  status: text('status').notNull(),
  statusDetail: text('status_detail'),
  dmSentAt: timestamp('dm_sent_at', { withTimezone: true }),
  replySentAt: timestamp('reply_sent_at', { withTimezone: true }),
  metaDmMessageId: text('meta_dm_message_id'),
  decisionReason: text('decision_reason'),
  decisionSignals: jsonb('decision_signals'),
  forceRequested: boolean('force_requested'),
  // Última etapa enviada com botão. O toque devolve o evento à fila.
  step: text('step', { enum: steps }),
  tappedAt: timestamp('tapped_at', { withTimezone: true }),
  secondSentAt: timestamp('second_sent_at', { withTimezone: true }),
  // Mensagens automáticas além da principal. Separa a automação de uma conversa humana.
  stepMessageIds: text('step_message_ids').array(),
  rawPayload: jsonb('raw_payload').notNull(),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp('processed_at', { withTimezone: true })
}, t => ({
  metaEventIdUnique: uniqueIndex('events_meta_event_id_unique').on(t.accountId, t.metaEventId),
  accountReceived: index('events_account_received').on(t.accountId, t.receivedAt.desc()),
  status: index('events_status').on(t.status),
  keyword: index('events_keyword').on(t.matchedKeywordId).where(sql`matched_keyword_id IS NOT NULL`),
  dmMessageId: index('events_dm_message_id').on(t.metaDmMessageId).where(sql`meta_dm_message_id IS NOT NULL`),
  stepMessages: index('events_step_messages').using('gin', t.stepMessageIds).where(sql`step_message_ids IS NOT NULL`),
  openStep: index('events_open_step').on(t.accountId, t.fromIgUserId).where(sql`step IS NOT NULL AND dm_sent_at IS NULL`),
  echoLookup: index('events_echo_lookup').on(t.accountId, t.metaObjectId, t.eventType, t.status, t.receivedAt.desc())
}));

export const dedupSends = pgTable('dedup_sends', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  fromIgUserId: text('from_ig_user_id').notNull(),
  metaObjectId: text('meta_object_id').notNull(),
  keywordId: uuid('keyword_id').notNull().references(() => keywords.id, { onDelete: 'cascade' }),
  sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow()
}, t => ({
  unique: uniqueIndex('dedup_sends_unique').on(t.accountId, t.fromIgUserId, t.metaObjectId, t.keywordId),
  userRecent: index('dedup_sends_user_recent').on(t.accountId, t.fromIgUserId, t.sentAt.desc()),
  userKeyword: index('dedup_sends_user_keyword').on(t.accountId, t.fromIgUserId, t.keywordId)
}));

export const authAttempts = pgTable('auth_attempts', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  email: text('email').notNull(),
  ip: text('ip'),
  success: boolean('success').notNull(),
  attemptedAt: timestamp('attempted_at', { withTimezone: true }).notNull().defaultNow()
}, t => ({
  emailRecent: index('auth_attempts_email_recent').on(t.email, t.attemptedAt.desc()),
  ipRecent: index('auth_attempts_ip_recent').on(t.ip, t.attemptedAt.desc())
}));

export const readKeys = pgTable('read_keys', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  name: text('name').notNull(),
  // SHA-256 da chave. O valor só aparece na criação.
  // Vazio nas chaves anteriores à equipe. Nas demais, vale a mesma regra dos convites.
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'cascade' }),
  hash: text('hash').notNull().unique('read_keys_hash_unique'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true })
});

export const settings = pgTable('settings', {
  accountId: uuid('account_id').primaryKey().references(() => accounts.id, { onDelete: 'cascade' }),
  globalUserCooldownH: integer('global_user_cooldown_h'),
  defaultReplyText: text('default_reply_text'),
  intentMode: intentMode('intent_mode'),
  reviewPhrases: text('review_phrases').array().notNull().default(sql`'{}'::text[]`),
  intentGuardEnabled: boolean('intent_guard_enabled').notNull().default(true),
  conversationWindowH: integer('conversation_window_h').notNull().default(24),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

export const moderatedMedia = pgTable('moderated_media', {
  mediaId: text('media_id').notNull(),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, t => ({
  pk: primaryKey({ name: 'moderated_media_account_id_media_id_pk', columns: [t.accountId, t.mediaId] }),
  accountEnabled: index('moderated_media_account_enabled').on(t.accountId).where(sql`enabled = true`)
}));

export const moderationActions = pgTable('moderation_actions', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  mediaId: text('media_id').notNull(),
  commentId: text('comment_id').notNull(),
  fromUsername: text('from_username'),
  commentText: text('comment_text'),

  verdict: text('verdict').notNull(),
  hiddenAt: timestamp('hidden_at', { withTimezone: true }),

  hiddenBy: text('hidden_by'),
  undoneAt: timestamp('undone_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, t => ({
  accountComment: unique('moderation_actions_account_comment_unique').on(t.accountId, t.commentId),
  accountCreated: index('moderation_actions_account_created').on(t.accountId, t.createdAt.desc()),
  mediaCreated: index('moderation_actions_media_created').on(t.mediaId, t.createdAt.desc())
}));

export type Account = typeof accounts.$inferSelect;
export type Keyword = typeof keywords.$inferSelect;
export type Link = typeof links.$inferSelect;
export type IgMedia = typeof igMedia.$inferSelect;
export type Event = typeof events.$inferSelect;
export type ModeratedMedia = typeof moderatedMedia.$inferSelect;
export type ModerationAction = typeof moderationActions.$inferSelect;
