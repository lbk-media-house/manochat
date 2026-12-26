'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowUp, ArrowUpDown, ExternalLink, Pencil, Search, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { extractUrl } from '@/lib/extract-url';
import { formatDateTime } from '@/lib/format-date';
import { deleteKeyword, toggleActive } from './actions';
import { NEXT_POST } from '@/lib/next-post';

export type KeywordRow = {
  id: string;
  account: string;
  primaryTerm: string;
  variations: string[];
  dmMessage: string;
  timesSent: number;
  /** Destino do primeiro botão. */
  button: string | null;
  /** null quando nenhuma mensagem com botões foi enviada. */
  clicks: { sent: number; clicked: number } | null;
  lastSentAt: string | null;
  isActive: boolean;
  mediaId: string | null;
  mediaPermalink: string | null;
  mediaShortcode: string | null;
};

type SortKey = 'palavra' | 'conta' | 'variacoes' | 'destino' | 'post' | 'enviadas' | 'cliques' | 'ultimo' | 'ativo';
type SortDir = 'asc' | 'desc';

function SortableHead({
  label, sortKey, sort, onSort, className,
}: {
  label: string;
  sortKey: SortKey;
  sort: { key: SortKey; dir: SortDir };
  onSort: (key: SortKey) => void;
  className?: string;
}) {
  const active = sort.key === sortKey;
  const Icon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
  return (
    <TableHead className={className} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className="inline-flex items-center gap-1 uppercase transition-colors hover:text-foreground"
      >
        {label}
        <Icon className={active ? 'size-3.5 text-primary' : 'size-3.5 text-muted-foreground/50'} aria-hidden="true" />
      </button>
    </TableHead>
  );
}

export function KeywordsTable({ rows, showAccount }: { rows: KeywordRow[]; showAccount: boolean }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: 'enviadas', dir: 'desc' });

  const handleSort = (key: SortKey) => {
    setSort((current) => (
      current.key === key
        ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'asc' }
    ));
  };

  const prepared = useMemo(() => rows.map((r) => ({ ...r, dest: extractUrl(r.button ?? r.dmMessage) })), [rows]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = !q ? prepared : prepared.filter((r) => (
      r.primaryTerm.toLowerCase().includes(q)
      || r.variations.some((v) => v.toLowerCase().includes(q))
      || (r.dest ? `${r.dest.display} ${r.dest.url}`.toLowerCase().includes(q) : false)
    ));

    const dir = sort.dir === 'asc' ? 1 : -1;
    const value = (r: (typeof filtered)[number]) => {
      switch (sort.key) {
        case 'palavra': return r.primaryTerm.toLowerCase();
        case 'conta': return r.account.toLowerCase();
        case 'variacoes': return r.variations.join(', ').toLowerCase();
        case 'destino': return r.dest ? r.dest.display.toLowerCase() : '';
        case 'post': return r.mediaShortcode ? r.mediaShortcode.toLowerCase() : '';
        case 'enviadas': return r.timesSent;
        case 'cliques': return r.clicks?.clicked ?? -1;
        case 'ultimo': return r.lastSentAt ? Date.parse(r.lastSentAt) : -Infinity;
        case 'ativo': return r.isActive ? 1 : 0;
      }
    };
    return [...filtered].sort((a, b) => {
      const va = value(a); const vb = value(b);
      if (va < vb) return -1 * dir;
      if (va > vb) return 1 * dir;
      return a.primaryTerm.localeCompare(b.primaryTerm);
    });
  }, [prepared, query, sort]);

  return (
    <div className="space-y-4">
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar palavra, variação ou destino..."
          aria-label="Buscar palavras-chave"
          className="pl-9"
        />
      </div>

      <Card className="gap-0 overflow-hidden py-0">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50">
              <SortableHead label="Palavra" sortKey="palavra" sort={sort} onSort={handleSort} className="px-4" />
              {showAccount && <SortableHead label="Conta" sortKey="conta" sort={sort} onSort={handleSort} />}
              <SortableHead label="Variações" sortKey="variacoes" sort={sort} onSort={handleSort} />
              <SortableHead label="Destino" sortKey="destino" sort={sort} onSort={handleSort} />
              <SortableHead label="Post" sortKey="post" sort={sort} onSort={handleSort} />
              <SortableHead label="Enviadas" sortKey="enviadas" sort={sort} onSort={handleSort} />
              <SortableHead label="Cliques" sortKey="cliques" sort={sort} onSort={handleSort} />
              <SortableHead label="Último" sortKey="ultimo" sort={sort} onSort={handleSort} />
              <SortableHead label="Ativo" sortKey="ativo" sort={sort} onSort={handleSort} />
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="px-4 py-3 font-medium">
                  <Link href={`/keywords/${r.id}/results`} title="Ver resultados" className="underline decoration-border underline-offset-2 hover:decoration-foreground">{r.primaryTerm}</Link>
                </TableCell>
                {showAccount && <TableCell className="max-w-36 truncate" title={'@' + r.account}>@{r.account}</TableCell>}
                <TableCell className="text-muted-foreground">{r.variations.join(', ') || '-'}</TableCell>
                <TableCell>
                  {r.dest
                    ? <a href={r.dest.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-foreground hover:text-primary underline decoration-border decoration-1 underline-offset-2 max-w-[260px] truncate align-bottom" title={r.dest.url}>
                        <ExternalLink className="w-3 h-3 shrink-0 text-muted-foreground" />
                        <span className="truncate">{r.dest.display}</span>
                      </a>
                    : <span className="text-muted-foreground">-</span>}
                </TableCell>
                <TableCell>
                  {r.mediaShortcode
                    ? <a href={r.mediaPermalink ?? '#'} target="_blank" rel="noreferrer" className="underline">{r.mediaShortcode}</a>
                    : <span className="text-muted-foreground">{r.mediaId === NEXT_POST ? 'Próxima publicação' : r.mediaId ? 'Uma publicação' : 'Todos'}</span>}
                </TableCell>
                <TableCell className="tabular-nums">{r.timesSent}</TableCell>
                <TableCell className="tabular-nums">
                  {r.clicks
                    ? <span title={`${r.clicks.clicked} de ${r.clicks.sent} mensagens com botões`}>{r.clicks.clicked} <span className="text-muted-foreground">({Math.round(r.clicks.clicked / r.clicks.sent * 100)}%)</span></span>
                    : <span className="text-muted-foreground">-</span>}
                </TableCell>
                <TableCell className="text-muted-foreground">{r.lastSentAt ? formatDateTime(r.lastSentAt) : '-'}</TableCell>
                <TableCell>
                  <form action={toggleActive.bind(null, r.id, !r.isActive)}>
                    <Badge render={<button type="submit" aria-label="Alternar estado" />} variant={r.isActive ? 'secondary' : 'outline'} className={r.isActive ? undefined : 'text-muted-foreground'}>
                      {r.isActive ? 'ativo' : 'inativo'}
                    </Badge>
                  </form>
                </TableCell>
                <TableCell className="pr-3">
                  <div className="flex justify-end">
                    <Button variant="ghost" size="icon-sm" nativeButton={false} aria-label={`Editar ${r.primaryTerm}`} title="Editar" render={<Link href={`/keywords/${r.id}`} />}><Pencil /></Button>
                    <form action={deleteKeyword.bind(null, r.id)}>
                      <Button type="submit" variant="ghost" size="icon-sm" aria-label={`Excluir ${r.primaryTerm}`} title="Excluir" className="text-destructive hover:text-destructive"><Trash2 /></Button>
                    </form>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {!visible.length && (
              <TableRow>
                <TableCell colSpan={showAccount ? 10 : 9} className="px-4 py-8 text-center text-muted-foreground">
                  {rows.length ? 'Nenhuma keyword corresponde à busca' : 'Nenhuma keyword cadastrada'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
