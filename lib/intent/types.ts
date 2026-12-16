import type { MatchKind } from '@/lib/matching/match';

export const intentModes = ['exact', 'ai', 'review', 'any'] as const;
export type IntentMode = typeof intentModes[number];

export type Channel = 'comment' | 'dm' | 'story_reply' | 'mention';

export type HoldReason = 'expressao_revisao' | 'revisao_manual' | 'aproximada' | 'ja_recebeu' | 'fuzzy_palavra_comum' | 'conversa_ativa' | 'ambiguo' | 'classificador_conversa';

export interface IntentSignals {
  channel: Channel;
  kind: MatchKind;
  distance: number;
  matchedToken: string;
  candidate: string;
  coverage: number;
  tokenCount: number;
  wholeMessage: boolean;
  symbolMismatch: boolean;
  reviewPhrase: boolean;
  alreadyReceivedThisLink: boolean;
  humanThreadActive: boolean;
}

export type IntentDecision =
  | { action: 'send'; reason: 'intencao_clara' | 'correspondencia' }
  | { action: 'hold'; reason: HoldReason }
  | { action: 'gray'; reason: 'ambiguo' };

export const HOLD_REASON_LABELS: Record<HoldReason, string> = {
  expressao_revisao: 'expressão marcada para revisão',
  revisao_manual: 'revisão manual da regra',
  aproximada: 'correspondência aproximada',
  ja_recebeu: 'já recebeu esta resposta',
  fuzzy_palavra_comum: 'palavra parecida em conversa',
  conversa_ativa: 'conversa em andamento',
  ambiguo: 'o texto difere do termo',
  classificador_conversa: 'a IA não confirmou o pedido'
};

export type SendReason = 'correspondencia' | 'intencao_clara' | 'pedido_em_comentario' | 'classificador_pedido' | 'forcado';

export type DecisionReason = HoldReason | SendReason;

export const DECISION_REASON_LABELS: Record<DecisionReason, string> = {
  ...HOLD_REASON_LABELS,
  correspondencia: 'qualquer correspondência',
  intencao_clara: 'correspondência direta',
  pedido_em_comentario: 'pedido em comentário',
  classificador_pedido: 'a IA leu como pedido',
  forcado: 'enviado manualmente'
};

export function decisionReasonLabel(reason: string | null | undefined): string {
  if (!reason) return '-';
  const labels: Record<string, string> = DECISION_REASON_LABELS;
  return labels[reason] ?? reason;
}
