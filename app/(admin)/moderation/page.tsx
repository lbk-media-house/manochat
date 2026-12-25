import { accounts, db, moderatedMedia, moderationActions, igMedia } from '@/lib/db';
import { selectedAccount } from '@/lib/accounts';
import { and, desc, eq } from 'drizzle-orm';
import { ShieldBan } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { ModerationAddForm } from '@/components/moderation-add-form';
import { formatDate, formatDateTime } from '@/lib/format-date';
import { resolveMedia } from '../keywords/actions';
import { enableModeration, setModerationEnabled, undoHide, hideNow } from './actions';

export const dynamic = 'force-dynamic';

export default async function ModerationPage() {
  if (process.env.MANOCHAT_MODE === 'test') {
    return <p>A moderação de comentários fica desativada nesta instalação de teste.</p>;
  }
  const { list, selected, showAccount } = await selectedAccount();
  const posts = await db.select({
    accountId: moderatedMedia.accountId,
    account: accounts.igUsername,
    mediaId: moderatedMedia.mediaId,
    enabled: moderatedMedia.enabled,
    createdAt: moderatedMedia.createdAt,
    shortcode: igMedia.shortcode,
    permalink: igMedia.permalink,
    caption: igMedia.caption
  }).from(moderatedMedia)
    .innerJoin(accounts, eq(accounts.id, moderatedMedia.accountId))
    .leftJoin(igMedia, and(eq(igMedia.accountId, moderatedMedia.accountId), eq(igMedia.id, moderatedMedia.mediaId)))
    .where(selected ? eq(moderatedMedia.accountId, selected.id) : undefined)
    .orderBy(desc(moderatedMedia.createdAt));

  const acoes = await db.select({
    account: accounts.igUsername,
    id: moderationActions.id,
    mediaId: moderationActions.mediaId,
    commentId: moderationActions.commentId,
    fromUsername: moderationActions.fromUsername,
    commentText: moderationActions.commentText,
    verdict: moderationActions.verdict,
    hiddenAt: moderationActions.hiddenAt,
    hiddenBy: moderationActions.hiddenBy,
    undoneAt: moderationActions.undoneAt,
    createdAt: moderationActions.createdAt,
    shortcode: igMedia.shortcode
  }).from(moderationActions)
    .innerJoin(accounts, eq(accounts.id, moderationActions.accountId))
    .leftJoin(igMedia, and(eq(igMedia.accountId, moderationActions.accountId), eq(igMedia.id, moderationActions.mediaId)))
    .where(selected ? eq(moderationActions.accountId, selected.id) : undefined)
    .orderBy(desc(moderationActions.createdAt))
    .limit(100);

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold flex items-center gap-2">
        <ShieldBan className="w-5 h-5 text-muted-foreground" /> Moderação
      </h1>

      <p className="text-sm text-muted-foreground max-w-2xl">
        A moderação vale só nas publicações listadas aqui, e só para comentários que chegarem
        depois de ativada. Comentários já publicados no post permanecem.
      </p>

      <ModerationAddForm key={selected?.id ?? 'all'} accounts={list} accountId={selected?.id ?? ''} onResolveMedia={resolveMedia} onEnable={enableModeration} />

      <div className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground">Publicações moderadas</h2>
        <Card className="gap-0 overflow-hidden py-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="px-4">Publicação</TableHead>
                {showAccount && <TableHead>Conta</TableHead>}
                <TableHead>Legenda</TableHead>
                <TableHead>Desde</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Ação</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {posts.map(p => (
                <TableRow key={p.accountId + p.mediaId}>
                  <TableCell className="px-4">
                    {p.permalink
                      ? <a href={p.permalink} target="_blank" rel="noreferrer" className="underline">{p.shortcode}</a>
                      : p.mediaId}
                  </TableCell>
                  {showAccount && <TableCell>@{p.account}</TableCell>}
                  <TableCell className="max-w-xs truncate text-muted-foreground" title={p.caption ?? ''}>{p.caption ?? '-'}</TableCell>
                  <TableCell className="text-muted-foreground tabular-nums">{formatDate(p.createdAt)}</TableCell>
                  <TableCell>
                    <Badge variant={p.enabled ? 'secondary' : 'outline'} className={p.enabled ? undefined : 'text-muted-foreground'}>
                      {p.enabled ? 'ativa' : 'desligada'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <form action={setModerationEnabled.bind(null, p.accountId, p.mediaId, !p.enabled)}>
                      <Button type="submit" variant="outline" size="sm">{p.enabled ? 'Desligar' : 'Ligar'}</Button>
                    </form>
                  </TableCell>
                </TableRow>
              ))}
              {!posts.length && (
                <TableRow>
                  <TableCell colSpan={showAccount ? 6 : 5} className="px-4 py-8 text-center text-muted-foreground">
                    Nenhuma publicação moderada. Cole o link de um post acima para começar.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Card>
      </div>

      <div className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground">Histórico de decisões</h2>
        <Card className="gap-0 overflow-hidden py-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="px-4">Quando</TableHead>
                <TableHead>Publicação</TableHead>
                {showAccount && <TableHead>Conta</TableHead>}
                <TableHead>De</TableHead>
                <TableHead>Comentário</TableHead>
                <TableHead>Veredito IA</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Ação</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {acoes.map(a => {
                const oculto = Boolean(a.hiddenAt && !a.undoneAt);
                const falhou = a.verdict === 'ocultado' && !a.hiddenAt;
                return (
                  <TableRow key={a.id}>

                    <TableCell className="px-4 text-muted-foreground tabular-nums">
                      {formatDateTime(a.createdAt)}
                    </TableCell>
                    <TableCell>{a.shortcode ?? a.mediaId}</TableCell>
                    {showAccount && <TableCell>@{a.account}</TableCell>}
                    <TableCell className="max-w-[140px] truncate" title={a.fromUsername ?? ''}>{a.fromUsername ?? '-'}</TableCell>
                    <TableCell className="max-w-[170px] truncate" title={a.commentText ?? ''}>{a.commentText ?? '-'}</TableCell>
                    <TableCell>
                      {a.verdict === 'ocultado'
                        ? <Badge variant="outline" className="text-primary border-primary/40">ocultar</Badge>
                        : <Badge variant="outline" className="text-muted-foreground">manter</Badge>}
                    </TableCell>
                    <TableCell>
                      {oculto
                        ? a.hiddenBy === 'humano'
                          ? <Badge variant="secondary">oculto por você</Badge>
                          : <Badge variant="outline" className="text-primary border-primary/40">oculto pela IA</Badge>
                        : falhou
                          ? <Badge variant="destructive">falha ao ocultar</Badge>
                          : <Badge variant="outline" className="text-muted-foreground">visível</Badge>}
                    </TableCell>
                    <TableCell className="text-right">
                      {oculto ? (
                        <form action={undoHide.bind(null, a.id)}>
                          <Button type="submit" variant="outline" size="sm">Reexibir</Button>
                        </form>
                      ) : (
                        <form action={hideNow.bind(null, a.id)}>
                          <Button type="submit" variant="outline" size="sm">
                            {falhou ? 'Tentar de novo' : 'Ocultar'}
                          </Button>
                        </form>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
              {!acoes.length && (
                <TableRow>
                  <TableCell colSpan={showAccount ? 8 : 7} className="px-4 py-8 text-center text-muted-foreground">Nenhuma decisão ainda</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Card>
      </div>
    </div>
  );
}
