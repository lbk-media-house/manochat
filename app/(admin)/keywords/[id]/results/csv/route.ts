import type { NextRequest } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { findRule, resultRange, ruleResults } from '@/lib/results';

export const dynamic = 'force-dynamic';

// O layout do painel não protege rotas. A sessão é conferida aqui.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getServerSession(authOptions))?.user) return new Response(null, { status: 401 });
  const rule = await findRule((await params).id);
  if (!rule) return new Response(null, { status: 404 });
  const range = resultRange(req.nextUrl.searchParams.get('range'));
  const { days } = await ruleResults(rule.id, range.hours / 24);
  // Só datas e números. O ponto e vírgula e a marca inicial fazem o Excel em português abrir em colunas.
  const lines = [['Dia', 'Pedidos', 'Enviadas', 'Com clique', 'Retidas', 'Repetidas', 'Falhas'],
    ...days.map(({ day, matched, sent, clicked, held, repeated, failed }) => [day, matched, sent, clicked, held, repeated, failed])];
  return new Response('\uFEFF' + lines.map(line => line.join(';') + '\r\n').join(''), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="resultados-${range.key}.csv"`, 'Cache-Control': 'no-store' }
  });
}
