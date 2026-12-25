import { z } from 'zod';
import { logger } from '@/lib/logger';

export interface ParsedEvent {
  accountIgUserId: string;
  eventType: 'comment' | 'dm' | 'mention' | 'story_reply';
  metaEventId: string | null;
  metaObjectId: string | null;
  fromIgUserId: string;
  fromUsername: string | null;
  rawText: string | null;
  rawPayload: unknown;
  isEcho?: boolean;
  notificationTime?: number;
}

const fromSchema = z.object({
  id: z.string(),
  username: z.string().optional()
}).passthrough();

// O login direto envia o comentário em `id`. O unificado usa `comment_id` e identifica a publicação original de um anúncio.
const commentValueSchema = z.object({
  id: z.string().optional(),
  comment_id: z.string().optional(),
  text: z.string().optional(),
  parent_id: z.string().optional(),
  from: fromSchema.optional(),
  media: z.object({
    id: z.string().optional(),
    original_media_id: z.string().optional(),
    media_product_type: z.string().optional()
  }).passthrough().optional()
}).passthrough();

const commentChangeSchema = z.object({
  field: z.literal('comments'),
  value: commentValueSchema
});

const otherChangeSchema = z.object({
  field: z.string().refine(field => field !== 'comments'),
  value: z.unknown()
});

const messagingItemSchema = z.object({
  sender: z.object({ id: z.string() }).passthrough(),
  recipient: z.object({ id: z.string() }).passthrough().optional(),
  timestamp: z.number().optional(),
  message: z.object({
    mid: z.string().optional(),
    text: z.string().optional(),
    attachments: z.array(z.object({
      type: z.string(),
      payload: z.unknown().optional()
    }).passthrough()).optional(),
    reply_to: z.object({
      story: z.unknown().optional(),
      mid: z.string().optional()
    }).passthrough().optional()
  }).passthrough().optional()
}).passthrough();

const entrySchema = z.object({
  id: z.string(),
  time: z.number().optional(),
  changes: z.array(z.union([commentChangeSchema, otherChangeSchema])).optional(),
  messaging: z.array(messagingItemSchema).optional()
}).passthrough();

const webhookSchema = z.object({
  object: z.literal('instagram'),
  entry: z.array(entrySchema)
});

function slimComment(value: z.infer<typeof commentValueSchema>) {
  const { id, original_media_id: original } = value.media ?? {};
  return {
    field: 'comments',
    value: {
      id: value.comment_id ?? value.id,
      text: value.text,
      parent_id: value.parent_id,
      from: value.from ? { id: value.from.id, username: value.from.username } : undefined,
      media: value.media ? { id: value.media.id, media_product_type: value.media.media_product_type } : undefined,
      ad_media_id: original && id && original !== id ? id : undefined
    }
  };
}

function slimMessaging(m: z.infer<typeof messagingItemSchema>) {
  return {
    sender: { id: m.sender.id },
    recipient: m.recipient ? { id: m.recipient.id } : undefined,
    timestamp: m.timestamp,
    message: m.message ? {
      mid: m.message.mid,
      text: m.message.text,
      attachments: m.message.attachments?.map(a => ({ type: a.type })),
      reply_to: m.message.reply_to ? { mid: m.message.reply_to.mid, story: m.message.reply_to.story ? true : undefined } : undefined
    } : undefined
  };
}

export function parseEvents(payload: unknown): ParsedEvent[] {
  const parsed = webhookSchema.safeParse(payload);
  if (!parsed.success) {
    logger.warn({ issues: parsed.error.issues.slice(0, 3) }, 'webhook payload failed schema validation');
    return [];
  }
  const out: ParsedEvent[] = [];
  for (const entry of parsed.data.entry) {
    const accountIgUserId = entry.id;
    if (entry.changes) {
      for (const change of entry.changes) {
        if (change.field === 'comments') {
          const v = (change as z.infer<typeof commentChangeSchema>).value;
          out.push({
            accountIgUserId,
            eventType: 'comment',
            notificationTime: entry.time,
            metaEventId: v.comment_id ?? v.id ?? null,
            metaObjectId: v.media?.original_media_id ?? v.media?.id ?? null,
            fromIgUserId: v.from?.id ?? '',
            fromUsername: v.from?.username ?? null,
            rawText: v.text ?? null,
            rawPayload: slimComment(v)
          });
        }
      }
    }
    if (entry.messaging) {
      for (const m of entry.messaging) {
        const att = m.message?.attachments?.[0];
        let eventType: ParsedEvent['eventType'] = 'dm';
        if (att?.type === 'story_mention') eventType = 'mention';
        else if (m.message?.reply_to?.story) eventType = 'story_reply';
        out.push({
          accountIgUserId,
          eventType,
          notificationTime: m.timestamp,
          isEcho: m.message?.is_echo === true,
          metaEventId: m.message?.mid ?? null,
          metaObjectId: m.recipient?.id ?? null,
          fromIgUserId: m.sender.id,
          fromUsername: null,
          rawText: m.message?.text ?? null,
          rawPayload: slimMessaging(m)
        });
      }
    }
  }
  return out;
}
