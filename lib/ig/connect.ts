import { and, asc, eq } from 'drizzle-orm';
import { accounts, db, settings, type Account } from '@/lib/db';
import { encrypt } from '@/lib/crypto';
import { logger } from '@/lib/logger';
import { getBoss, QUEUE_SYNC_MEDIA } from '@/lib/queue/boss';
import { matchingInstallation } from '@/lib/test-visitors';
import { subscribeAccount, type Owner } from './connection';

// Estas funções recebem o token já conferido. Ficam fora do arquivo de ações para não virarem endpoints.

export async function addAccounts(owners: Owner[], token: string, expiresAt: Date | null = null) {
  if (!owners.length) return [];
  try {
    return await db.transaction(async tx => {
      const [base] = await tx.select().from(accounts).orderBy(asc(accounts.createdAt), asc(accounts.id)).limit(1);
      if (!base || !matchingInstallation(base)) return [];
      const rows = await tx.insert(accounts).values(owners.map(owner => ({
        igLogin: base.igLogin, metaAppId: base.metaAppId, webhookVerifyToken: base.webhookVerifyToken,
        igUserId: owner.user_id, igUsername: owner.username, igAccessToken: encrypt(token), tokenExpiresAt: expiresAt, validatedAt: new Date()
      }))).onConflictDoNothing({ target: accounts.igUserId }).returning();
      if (rows.length) await tx.insert(settings).values(rows.map(row => ({ accountId: row.id })));
      return rows;
    });
  } catch {
    // O erro do banco traz os valores da consulta, inclusive o verificador do webhook.
    logger.error('Falha ao gravar as contas conectadas');
    return null;
  }
}

/** Troca o token das contas dadas. Se a obrigatória mudou durante a consulta à Meta, nada é salvo. */
export async function replaceToken(targets: Account[], owners: Owner[], token: string, expiresAt: Date | null = null, required?: string) {
  const names = new Map(owners.map(owner => [owner.user_id, owner.username]));
  return db.transaction(async tx => {
    const saved: Account[] = [];
    for (const { id, igUserId, igAccessToken } of targets) {
      const [row] = await tx.update(accounts).set({
        igAccessToken: encrypt(token), igUsername: names.get(igUserId)!, isActive: true,
        tokenExpiresAt: expiresAt, metricsAllowed: null, validatedAt: new Date(), updatedAt: new Date()
      // Desconectar troca o token guardado. O que foi feito durante a consulta à Meta tem precedência.
      }).where(and(eq(accounts.id, id), eq(accounts.igAccessToken, igAccessToken))).returning();
      if (row) saved.push(row);
      else if (id === required) throw new Error('A conta mudou durante a troca. Tente de novo.');
    }
    return saved;
  });
}

export async function requestSync(accountId: string) {
  try {
    const boss = await getBoss();
    // Vencido o prazo, a fila repete a tarefa sem interromper a primeira. Ele cobre a leitura inteira.
    await boss.send(QUEUE_SYNC_MEDIA, { accountId }, { expireInSeconds: 3600, retryLimit: 1 });
  } catch {
    logger.warn({ accountId }, 'As publicações serão lidas na próxima sincronização');
  }
}

export async function subscribed(accountId: string, igUserId: string, token: string) {
  try {
    await subscribeAccount(igUserId, token);
    return true;
  } catch {
    logger.warn({ accountId }, 'A Meta não confirmou a inscrição da conta');
    return false;
  }
}

/** Grava o que foi autorizado no login. Uma conta desconectada só volta se o login partiu dela. */
export async function connectOwners(owners: Owner[], token: string, expiresAt: Date | null, accountId: string | null) {
  const authorized = new Map(owners.map(owner => [owner.user_id, owner]));
  const known = (await db.select().from(accounts)).filter(row => matchingInstallation(row) && authorized.has(row.igUserId));
  if (accountId && !known.some(row => row.id === accountId)) return null;
  const renewed = await replaceToken(known.filter(row => row.isActive || row.id === accountId), owners, token, expiresAt, accountId ?? undefined);
  const taken = new Set(known.map(row => row.igUserId));
  const added = accountId ? [] : await addAccounts(owners.filter(owner => !taken.has(owner.user_id)), token, expiresAt);
  if (!added) throw new Error('As contas não foram gravadas.');

  const unsubscribed: string[] = [];
  for (const account of [...added, ...renewed]) {
    if (!await subscribed(account.id, account.igUserId, token)) unsubscribed.push(account.id);
    await requestSync(account.id);
  }
  const inactive = known.filter(row => !row.isActive && row.id !== accountId);
  return { added: added.map(row => row.id), renewed: renewed.map(row => row.id), inactive: inactive.map(row => row.id), unsubscribed };
}
