import type { MatchKind } from '@/lib/matching/match';

export type Channel = 'comment' | 'dm' | 'story_reply' | 'mention';

export type HoldReason = 'ja_recebeu' | 'fuzzy_palavra_comum' | 'conversa_ativa' | 'ambiguo' | 'classificador_conversa';

export interface IntentSignals {
  channel: Channel;
  kind: MatchKind;
  distance: number;
  matchedToken: string;
  candidate: string;
  coverage: number;
  tokenCount: number;
  matchedTokenIsCommonWord: boolean;
  keywordIsCommonWord: boolean;
  alreadyReceivedThisLink: boolean;
  humanThreadActive: boolean;
}

export type IntentDecision =
  | { action: 'send'; reason: 'intencao_clara' | 'pedido_em_comentario' }
  | { action: 'hold'; reason: HoldReason }
  | { action: 'gray'; reason: 'ambiguo' };

export const HOLD_REASON_LABELS: Record<HoldReason, string> = {
  ja_recebeu: 'já recebeu esse link',
  fuzzy_palavra_comum: 'palavra parecida em conversa',
  conversa_ativa: 'conversa em andamento',
  ambiguo: 'texto de conversa',
  classificador_conversa: 'a IA leu como conversa'
};

export type SendReason = 'intencao_clara' | 'pedido_em_comentario' | 'classificador_pedido' | 'forcado';

export type DecisionReason = HoldReason | SendReason;

export const DECISION_REASON_LABELS: Record<DecisionReason, string> = {
  ...HOLD_REASON_LABELS,
  intencao_clara: 'pedido claro do link',
  pedido_em_comentario: 'pedido em comentário',
  classificador_pedido: 'a IA leu como pedido',
  forcado: 'enviado manualmente'
};

export function decisionReasonLabel(reason: string | null | undefined): string {
  if (!reason) return '-';
  const labels: Record<string, string> = DECISION_REASON_LABELS;
  return labels[reason] ?? reason;
}
