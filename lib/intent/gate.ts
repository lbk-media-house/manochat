import type { IntentDecision, IntentSignals } from './types';

export const COVERAGE_SEND_THRESHOLD = 0.75;

export const COMMENT_REQUEST_MAX_TOKENS = 10;

export function decide(signals: IntentSignals): IntentDecision {
  if (signals.alreadyReceivedThisLink) {
    return { action: 'hold', reason: 'ja_recebeu' };
  }

  if (signals.kind === 'fuzzy' && signals.matchedTokenIsCommonWord) {
    return { action: 'hold', reason: 'fuzzy_palavra_comum' };
  }

  if (signals.coverage >= COVERAGE_SEND_THRESHOLD) {
    return { action: 'send', reason: 'intencao_clara' };
  }

  if (signals.channel !== 'comment' && signals.humanThreadActive) {
    return { action: 'hold', reason: 'conversa_ativa' };
  }

  if (signals.channel === 'comment' && signals.tokenCount <= COMMENT_REQUEST_MAX_TOKENS) {
    return { action: 'send', reason: 'pedido_em_comentario' };
  }

  return { action: 'gray', reason: 'ambiguo' };
}
