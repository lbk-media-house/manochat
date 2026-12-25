import type { accountDays, igMedia } from '@/lib/db';
import { APP_TIME_ZONE } from '@/lib/format-date';

const DAY_MS = 86400000;
const captions = ['Bastidores do estúdio', 'Guia de cores para iniciantes', 'Três erros comuns em capas', 'Antes e depois do projeto', 'Perguntas da semana',
  'Como organizo as referências', 'Checklist de entrega', 'Tipografia em telas pequenas', 'Aula aberta de composição', 'Ferramentas do mês', 'Processo completo em 60 segundos', 'Respondendo comentários'];

/** Publicações e seguidores inventados. A variação é fixa para que toda demonstração comece igual. */
export function demoMetrics(accountId: string, now = Date.now()) {
  const wave = (n: number, size: number) => Math.round((Math.sin(n * 2.3) + 1) / 2 * size);
  const media: (typeof igMedia.$inferInsert)[] = captions.map((caption, i) => {
    const reach = 900 + wave(i, 4200);
    return {
      id: 'demo-' + i, accountId, shortcode: 'DemoPost' + (100 + i), permalink: `https://www.instagram.com/p/DemoPost${100 + i}/`, caption,
      mediaType: i % 3 ? 'IMAGE' : 'VIDEO', postedAt: new Date(now - (i * 5 + 1) * DAY_MS), metricsAt: new Date(now),
      views: Math.round(reach * 1.6), reach, likes: Math.round(reach / 14), comments: Math.round(reach / 90), saved: Math.round(reach / 40), shares: Math.round(reach / 60)
    };
  });
  let followers = 4200;
  const days: (typeof accountDays.$inferInsert)[] = Array.from({ length: 60 }, (_, i) => {
    const newFollowers = 6 + wave(i, 24);
    followers += newFollowers - wave(i + 1, 14);
    return { accountId, day: new Date(now - (59 - i) * DAY_MS).toLocaleDateString('sv-SE', { timeZone: APP_TIME_ZONE }), followers, newFollowers };
  });
  return { media, days };
}
