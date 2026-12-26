import { type Transaction, db, events as eventsTable, accounts as accountsTable, keywords as kwTable, dedupSends, linkSends, settings as settingsTable, igMedia, moderatedMedia, moderationActions } from '@/lib/db';
import { eq, and, gt, isNull, or, sql } from 'drizzle-orm';
import { mayProcess } from '@/lib/test-visitors';
import { matchKeyword } from '@/lib/matching/match';
import { findUsername, sendDmToCommenter, sendDmToUser, postCommentOnMedia, setCommentHidden, MetaError } from '@/lib/meta/client';
import { activeButtons, trackedButtons } from '@/lib/links';
import { personalize } from '@/lib/dm-text';
import { decrypt } from '@/lib/crypto';
import { logger } from '@/lib/logger';
import { buildSignals } from '@/lib/intent/signals';
import { accountIntentMode, decide, matchesReviewPhrase } from '@/lib/intent/gate';
import { classifyIntent } from '@/lib/llm/classifier';
import { moderateComment } from '@/lib/llm/moderator';

export async function processEvent(eventId: string): Promise<void> {
  let decisionReasonForSend = 'intencao_clara';

  const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, eventId)).limit(1);
  if (!event) { logger.warn({ eventId }, 'event not found'); return; }
  if (event.status !== 'pending') { logger.info({ eventId, status: event.status }, 'event already processed'); return; }

  const force = event.forceRequested === true;
  if (force) logger.info({ eventId }, 'processando evento liberado manualmente');

  const [acc] = await db.select().from(accountsTable).where(eq(accountsTable.id, event.accountId)).limit(1);
  if (!acc) throw new Error(`account ${event.accountId} not found`);

  if (!acc.isActive) {
    await db.update(eventsTable).set({status: 'matched_failed', statusDetail: 'Conta desativada', processedAt: new Date()}).where(eq(eventsTable.id, eventId));
    return;
  }
  const blocked = { status: 'test_blocked', forceRequested: null, processedAt: new Date() };
  if (!mayProcess(acc, event)) {
    await db.update(eventsTable).set(blocked).where(eq(eventsTable.id, eventId));
    return;
  }
  const testing = acc.testVisitorIds !== null;
  // Duas contas da instalação na mesma publicação não podem responder uma à outra.
  const ours = await db.$count(accountsTable, and(eq(accountsTable.isActive, true), or(
    eq(accountsTable.igUserId, event.fromIgUserId),
    event.fromUsername ? sql`lower(${accountsTable.igUsername}) = lower(${event.fromUsername})` : undefined
  )));
  if (ours) {
    await db.update(eventsTable).set({ status: 'self_ignored', forceRequested: null, processedAt: new Date() }).where(eq(eventsTable.id, eventId));
    return;
  }

  if (!event.rawText) {
    await db.update(eventsTable).set({ status: 'no_match', statusDetail: 'no text', forceRequested: null, processedAt: new Date() }).where(eq(eventsTable.id, eventId));
    return;
  }

  if (!testing && event.eventType === 'comment' && event.metaEventId && event.metaObjectId && !force) {
    const [moderated] = await db.select().from(moderatedMedia).where(and(
      eq(moderatedMedia.accountId, event.accountId),
      eq(moderatedMedia.mediaId, event.metaObjectId),
      eq(moderatedMedia.enabled, true)
    )).limit(1);

    if (moderated) {
      const thisComment = and(eq(moderationActions.accountId, event.accountId), eq(moderationActions.commentId, event.metaEventId));
      const [previous] = await db.select().from(moderationActions).where(thisComment).limit(1);

      if (previous?.verdict === 'ocultado') {
        await db.update(eventsTable).set({
          status: 'moderated',
          statusDetail: previous.hiddenAt ? 'ocultado pela IA' : 'falha ao ocultar na Graph API',
          forceRequested: null,
          processedAt: new Date()
        }).where(eq(eventsTable.id, eventId));
        return;
      }

      if (!previous) {
        const [media] = await db.select({ caption: igMedia.caption, mediaType: igMedia.mediaType })
          .from(igMedia).where(and(eq(igMedia.accountId, event.accountId), eq(igMedia.id, event.metaObjectId))).limit(1);

        const payload = event.rawPayload as { value?: { parent_id?: unknown } } | null;

        const verdict = await moderateComment({
          text: event.rawText,
          caption: media?.caption ?? null,
          mediaType: media?.mediaType ?? null,
          isReply: Boolean(payload?.value?.parent_id)
        });
        const vaiOcultar = verdict === 'ocultar';

        await db.insert(moderationActions).values({
          accountId: event.accountId,
          mediaId: event.metaObjectId,
          commentId: event.metaEventId,
          fromUsername: event.fromUsername,
          commentText: event.rawText,
          verdict: vaiOcultar ? 'ocultado' : 'mantido',
          hiddenAt: null
        }).onConflictDoNothing();

        if (vaiOcultar) {
          let detail = 'ocultado pela IA';
          try {
            await setCommentHidden(event.metaEventId, true, decrypt(acc.igAccessToken));
            await db.update(moderationActions).set({ hiddenAt: new Date(), hiddenBy: 'ia' })
              .where(thisComment);
          } catch (err) {
            logger.warn({ err, eventId }, 'falha ao ocultar comentário');
            detail = 'falha ao ocultar na Graph API';
          }

          await db.update(eventsTable).set({
            status: 'moderated',
            statusDetail: detail,
            forceRequested: null,
            processedAt: new Date()
          }).where(eq(eventsTable.id, eventId));
          return;
        }
      }
    }
  }

  // O painel grava as políticas em outro processo. Leia as regras ativas a cada evento.
  const mediaId = event.eventType === 'comment' ? event.metaObjectId : null;
  const rules = await db.select().from(kwTable).where(and(
    eq(kwTable.accountId, event.accountId), eq(kwTable.isActive, true),
    or(isNull(kwTable.mediaId), mediaId ? eq(kwTable.mediaId, mediaId) : undefined)
  )).orderBy(kwTable.createdAt, kwTable.id);
  // A liberação nunca autoriza a resposta de outra regra, mesmo se a original foi excluída.
  // Um comentário achado pela busca ou devolvido à fila pode ser anterior à regra.
  const payload = event.rawPayload as { recovered?: string; since?: string; value?: { media?: { id?: string } } } | null;
  const recovered = payload?.recovered ?? payload?.since;
  const eligible = force ? rules.filter(rule => rule.id === event.matchedKeywordId)
    : recovered ? rules.filter(rule => rule.updatedAt <= new Date(recovered)) : rules;
  const specific = mediaId ? matchKeyword(event.rawText, eligible.filter(rule => rule.mediaId === mediaId)) : null;
  const match = specific ?? matchKeyword(event.rawText, eligible.filter(rule => rule.mediaId === null));
  if (!match) {
    await db.update(eventsTable).set({ status: 'no_match', forceRequested: null, processedAt: new Date() }).where(eq(eventsTable.id, eventId));
    return;
  }
  const matched = match.keyword;

  const [setting] = await db.select().from(settingsTable).where(eq(settingsTable.accountId, event.accountId)).limit(1);

  if (!force) {
    const mode = matched.intentMode ?? accountIntentMode(setting);
    const signals = await buildSignals({
      accountId: event.accountId,
      fromIgUserId: event.fromIgUserId,
      eventType: event.eventType,
      match,
      reviewPhrase: matchesReviewPhrase(event.rawText, setting?.reviewPhrases ?? []),
      conversationWindowH: setting?.conversationWindowH ?? 24
    });

    const decision = decide(signals, mode);

    let holdReason: string | null = null;
    let sendReason: string = 'intencao_clara';

    if (decision.action === 'hold') {
      holdReason = decision.reason;
    } else if (decision.action === 'gray' && testing) {
      holdReason = 'ambiguo';
    } else if (decision.action === 'gray') {
      const verdict = await classifyIntent({
        text: event.rawText,
        keyword: match.term,
        channel: signals.channel
      });
      if (verdict === 'pedido') {
        sendReason = 'classificador_pedido';
      } else {
        holdReason = 'classificador_conversa';
      }
    } else {
      sendReason = decision.reason;
    }

    if (holdReason) {
      logger.info({ eventId, reason: holdReason, keywordId: matched.id }, 'evento segurado pelo guard de intenção');
      await db.update(eventsTable).set({
        status: 'held',
        decisionReason: holdReason,
        decisionSignals: { ...signals, mode },
        matchedKeywordId: matched.id,
        forceRequested: null,
        processedAt: new Date()
      }).where(and(eq(eventsTable.id, eventId), eq(eventsTable.status, 'pending')));
      return;
    }

    decisionReasonForSend = sendReason;
  }

  const dedupKey = { accountId: event.accountId, fromIgUserId: event.fromIgUserId, metaObjectId: event.metaObjectId ?? '', keywordId: matched.id };
  if (!force) {
    const [dup] = await db.select().from(dedupSends).where(and(
      eq(dedupSends.accountId, dedupKey.accountId),
      eq(dedupSends.fromIgUserId, dedupKey.fromIgUserId),
      eq(dedupSends.metaObjectId, dedupKey.metaObjectId),
      eq(dedupSends.keywordId, dedupKey.keywordId)
    )).limit(1);
    if (dup) {
      await db.update(eventsTable).set({ status: 'deduped', statusDetail: 'user+post+keyword', matchedKeywordId: matched.id, forceRequested: null, processedAt: new Date() }).where(eq(eventsTable.id, eventId));
      return;
    }
  }

  if (setting?.globalUserCooldownH) {
    const since = new Date(Date.now() - setting.globalUserCooldownH * 3600_000);
    const [recent] = await db.select().from(dedupSends).where(and(
      eq(dedupSends.accountId, event.accountId),
      eq(dedupSends.fromIgUserId, event.fromIgUserId),
      gt(dedupSends.sentAt, since)
    )).limit(1);
    if (recent) {
      await db.update(eventsTable).set({ status: 'deduped', statusDetail: `cooldown ${setting.globalUserCooldownH}h`, matchedKeywordId: matched.id, forceRequested: null, processedAt: new Date() }).where(eq(eventsTable.id, eventId));
      return;
    }
  }

  const accessToken = decrypt(acc.igAccessToken);
  const username = event.fromUsername ?? (matched.dmMessage.includes('{username}') ? await findUsername(event.fromIgUserId, accessToken) : null);
  const message = personalize(matched.dmMessage, username);
  const links = await activeButtons(db, matched.id);
  const deliver = async () => {
    // Fora de qualquer transação: a mensagem pode chegar mesmo sem confirmação, e o link precisa abrir.
    const buttons = await trackedButtons(eventId, links);
    return event.eventType === 'comment' && event.metaEventId
      ? sendDmToCommenter(event.metaEventId, message, accessToken, acc.igUserId, buttons)
      : sendDmToUser(event.fromIgUserId, message, accessToken, acc.igUserId, buttons);
  };

  async function recordSend(tx: Transaction, messageId: string) {
    if (force) {
      await tx.insert(dedupSends).values(dedupKey).onConflictDoUpdate({
        target: [dedupSends.accountId, dedupSends.fromIgUserId, dedupSends.metaObjectId, dedupSends.keywordId],
        set: { sentAt: new Date() }
      });
    } else {
      await tx.insert(dedupSends).values(dedupKey);
    }
    if (links.length) await tx.update(linkSends).set({ delivered: true }).where(eq(linkSends.eventId, eventId));
    await tx.update(kwTable).set({ timesSent: sql`${kwTable.timesSent} + 1`, lastSentAt: new Date() }).where(eq(kwTable.id, matched.id));
    await tx.update(eventsTable).set({
      status: 'matched_sent',
      decisionReason: force ? 'forcado' : decisionReasonForSend,
      matchedKeywordId: matched.id,
      forceRequested: null,
      dmSentAt: new Date(),
      metaDmMessageId: messageId,
      processedAt: new Date()
    }).where(eq(eventsTable.id, eventId));
  }

  let dmRes: { messageId: string };
  try {
    if (testing) {
      // Uma edição da lista espera o envio em curso. Depois de salva, invalida toda a fila anterior.
      await db.transaction(async tx => {
        const [current] = await tx.select().from(accountsTable).where(eq(accountsTable.id, event.accountId)).for('share');
        // Uma exclusão em cascata também pode tocar o evento. Trave primeiro a regra.
        const [rule] = await tx.select().from(kwTable).where(eq(kwTable.id, matched.id)).for('update');
        const [pending] = await tx.select().from(eventsTable).where(eq(eventsTable.id, eventId)).for('update');
        if (pending?.status !== 'pending') return;
        if (!current?.isActive || current.igAccessToken !== acc.igAccessToken || !mayProcess(current, pending) ||
            !rule?.isActive || rule.accountId !== current.id || rule.updatedAt.getTime() !== matched.updatedAt.getTime() ||
            rule.dmMessage !== matched.dmMessage) {
          await tx.update(eventsTable).set(blocked).where(eq(eventsTable.id, eventId));
          return;
        }
        await recordSend(tx, (await deliver()).messageId);
      });
      return;
    }
    dmRes = await deliver();
  } catch (err) {
    // O rollback solta a trava da regra e ela pode ter sido removida antes deste registro.
    const matchedKeywordId = testing ? null : matched.id;
    if (err instanceof MetaError && err.isRateLimit()) {
      await db.update(eventsTable).set({ status: 'rate_limited', statusDetail: err.message, matchedKeywordId, processedAt: new Date() }).where(eq(eventsTable.id, eventId));
      throw err;
    }
    if (err instanceof MetaError && err.isTokenInvalid()) {
      await db.update(eventsTable).set({ status: 'matched_failed', statusDetail: 'token invalid', matchedKeywordId, forceRequested: null, processedAt: new Date() }).where(eq(eventsTable.id, eventId));
      logger.error({ accountId: acc.id }, 'IG token invalid');
      return;
    }
    const msg = 'Falha ao enviar a mensagem';
    await db.update(eventsTable).set({ status: 'matched_failed', statusDetail: msg, matchedKeywordId, forceRequested: null, processedAt: new Date() }).where(eq(eventsTable.id, eventId));
    return;
  }

  await db.transaction(tx => recordSend(tx, dmRes.messageId));

  const publicText = matched.replyText || setting?.defaultReplyText;
  if (!testing && publicText && event.eventType === 'comment' && event.metaObjectId) {
    try {
      // Em um anúncio, a resposta fica onde a pessoa comentou.
      await postCommentOnMedia(payload?.value?.media?.id ?? event.metaObjectId, personalize(publicText, username), accessToken);
      await db.update(eventsTable).set({ replySentAt: new Date() }).where(eq(eventsTable.id, eventId));
    } catch (err) {
      logger.warn({ err, eventId }, 'public reply failed (non-fatal)');
    }
  }
}
