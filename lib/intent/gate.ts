import { normalize } from '@/lib/matching/normalize';
import type { IntentDecision, IntentMode, IntentSignals } from './types';

export function accountIntentMode(settings?: { intentMode: IntentMode | null; intentGuardEnabled: boolean }): IntentMode {
  // Antes dos modos configuráveis, apenas a opção de desligar o filtro era explícita.
  return settings?.intentMode ?? (settings?.intentGuardEnabled === false ? 'any' : 'exact');
}

export function matchesReviewPhrase(text: string, phrases: string[]): boolean {
  if (!phrases.length) return false;
  const message = ' ' + normalize(text) + ' ';
  return phrases.some(phrase => message.includes(' ' + normalize(phrase) + ' '));
}

export function decide(signals: IntentSignals, mode: IntentMode = 'exact'): IntentDecision {
  if (signals.reviewPhrase) return { action: 'hold', reason: 'expressao_revisao' };
  if (mode === 'review') return { action: 'hold', reason: 'revisao_manual' };
  if (mode === 'any') return { action: 'send', reason: 'correspondencia' };

  if (signals.alreadyReceivedThisLink) return { action: 'hold', reason: 'ja_recebeu' };
  if (signals.kind === 'fuzzy') return { action: 'hold', reason: 'aproximada' };
  if (signals.wholeMessage) return { action: 'send', reason: 'intencao_clara' };
  if (signals.symbolMismatch) return { action: 'hold', reason: 'ambiguo' };
  if (signals.humanThreadActive) return { action: 'hold', reason: 'conversa_ativa' };
  if (mode === 'ai') return { action: 'gray', reason: 'ambiguo' };
  return { action: 'hold', reason: 'ambiguo' };
}
