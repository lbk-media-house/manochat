import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { accounts, db, type Account } from '@/lib/db';
import { decrypt } from '@/lib/crypto';
import { GraphError, graphRequest } from './connection';
import { demoConversations } from './demo-inbox';
import { accountNode } from './login';

// Nada desta tela é gravado. Cada visita lê a Meta, que devolve detalhes só das 20 mensagens mais recentes.
// https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/conversations-api
const REPLY_WINDOW_MS = 24 * 3600_000;
const conversationId = z.string().regex(/^[\w=:.-]{1,512}$/).refine(id => !/^\.+$/.test(id));

const person = z.object({ id: z.string(), username: z.string().optional() });
const message = z.object({ id: z.string(), created_time: z.coerce.date(), from: person.optional(), message: z.string().optional() });
const conversation = z.object({
  id: conversationId, updated_time: z.coerce.date().optional(),
  participants: z.object({ data: z.array(person) }).optional(), messages: z.object({ data: z.array(message) }).optional()
});
const page = z.object({
  data: z.array(conversation), paging: z.object({ next: z.string().optional(), cursors: z.object({ after: z.string().optional() }).optional() }).optional()
});
export type RawConversation = z.output<typeof conversation>;

export function inboxAvailable() {
  return process.env.MANOCHAT_MODE === 'live' || process.env.MANOCHAT_MODE === 'demo';
}

export async function inboxAccount(id: string) {
  if (!inboxAvailable() || !z.uuid().safeParse(id).success) return null;
  const [account] = await db.select().from(accounts).where(eq(accounts.id, id));
  return account?.isActive ? account : null;
}

function describe(account: Account, raw: RawConversation) {
  const own = (who?: z.output<typeof person>) => who !== undefined && (who.id === account.igUserId || who.username === account.igUsername);
  const messages = (raw.messages?.data ?? []).map(item => ({ id: item.id, at: item.created_time, own: own(item.from), text: item.message?.trim() || null }))
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  const people = (raw.participants?.data ?? []).filter(item => !own(item));
  return {
    id: raw.id, updatedAt: raw.updated_time ?? messages.at(-1)?.at ?? null, messages,
    // Uma conversa em grupo não tem um destinatário único.
    person: people.length === 1 ? people[0] : null,
    // Sem remetente não dá para saber quem escreveu. Só uma mensagem da pessoa abre o prazo.
    repliesUntil: new Date(Math.max(0, ...(raw.messages?.data ?? []).filter(item => item.from && !own(item.from)).map(item => item.created_time.getTime())) + REPLY_WINDOW_MS)
  };
}
export type Conversation = ReturnType<typeof describe>;

// Uma conversa com defeito pode derrubar a página inteira com o código 1. Pedir menos dados mantém a lista de pé.
const LIST_FIELDS = ['participants,updated_time,messages.limit(1){id,created_time,from,message}', 'participants,updated_time', 'updated_time'];

export async function listConversations(account: Account, after?: string) {
  if (process.env.MANOCHAT_MODE === 'demo') return { conversations: demoConversations(account).map(raw => describe(account, raw)), next: null };
  const token = decrypt(account.igAccessToken);
  for (const fields of LIST_FIELDS) {
    try {
      const query = new URLSearchParams({ platform: 'instagram', fields, limit: '25', ...after ? { after: after.slice(0, 1024) } : {} });
      const { data, paging } = page.parse(await graphRequest(accountNode(account.igUserId) + '/conversations?' + query, token));
      return { conversations: data.map(raw => describe(account, raw)), next: paging?.next && paging.cursors?.after || null };
    } catch (error) {
      if (!(error instanceof GraphError) || error.code !== 1 || fields === LIST_FIELDS.at(-1)) throw error;
    }
  }
  throw new Error('Lista vazia de campos');
}

/** null quando o endereço não corresponde a uma conversa desta conta. */
export async function readConversation(account: Account, id: string) {
  if (!conversationId.safeParse(id).success) return null;
  if (process.env.MANOCHAT_MODE === 'demo') {
    const raw = demoConversations(account).find(item => item.id === id);
    return raw ? describe(account, raw) : null;
  }
  return describe(account, conversation.parse(await graphRequest(
    // O ponto mantém o ID como caminho, mesmo quando ele parece um endereço.
    './' + id + '?fields=updated_time,participants,messages.limit(20){id,created_time,from,message}', decrypt(account.igAccessToken))));
}

/** O que dizer no painel. O texto da Meta pode reproduzir a credencial ou a conversa. */
export function inboxProblem(error: unknown) {
  const code = error instanceof GraphError ? error.code : null;
  if (code === 190) return 'O acesso desta conta venceu. Conecte de novo em Configurações.';
  if (code === 3 || code === 10 || code === 200) return 'A Meta não liberou as conversas desta conta. Confira a permissão de mensagens e, no app do Instagram, o acesso de apps às mensagens.';
  if (code !== null && [4, 17, 32, 613].includes(code)) return 'A Meta pediu uma pausa nas consultas. Espere um pouco antes de atualizar.';
  return 'A Meta não respondeu. Tente de novo em instantes.';
}
