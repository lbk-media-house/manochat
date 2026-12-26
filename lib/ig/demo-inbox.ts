import type { Account } from '@/lib/db';
import type { RawConversation } from './inbox';

/** Conversas inventadas para a demonstração. Os horários acompanham o relógio para mostrar uma conversa aberta e uma encerrada. */
export function demoConversations(account: Pick<Account, 'igUserId' | 'igUsername'>, now = Date.now()): RawConversation[] {
  const own = { id: account.igUserId, username: account.igUsername };
  const talk = (n: number, username: string, lines: [minutesAgo: number, own: boolean, text?: string][]): RawConversation => {
    const visitor = { id: '90' + n, username };
    return {
      id: 'demo-' + n, updated_time: new Date(now - lines.at(-1)![0] * 60_000), participants: { data: [own, visitor] },
      messages: { data: lines.map(([ago, isOwn, text], i) => ({ id: `demo-${n}-${i}`, created_time: new Date(now - ago * 60_000), from: isOwn ? own : visitor, message: text })) }
    };
  };
  return [
    talk(1, 'visitante_um', [[95, false, 'guia'], [94, true, 'Oi, visitante_um! Seu guia de exemplo está pronto.'], [12, false, 'Obrigado! Vocês têm uma versão para impressão?']]),
    talk(2, 'visitante_dois', [[300, false], [290, false, 'Mandei uma foto do resultado.']]),
    talk(3, 'visitante_tres', [[4000, false, 'guia'], [3999, true, 'Oi, visitante_tres! Seu guia de exemplo está pronto.']])
  ];
}
