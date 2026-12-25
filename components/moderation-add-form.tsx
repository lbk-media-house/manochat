'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AccountField, type AccountOption } from '@/components/account-select';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Media = { id: string; permalink: string; caption: string | null };

interface Props {
  accounts: AccountOption[];
  accountId: string;
  onResolveMedia: (accountId: string, url: string) => Promise<Media | null>;
  onEnable: (accountId: string, url: string) => Promise<{ ok: true } | { ok: false; error: string }>;
}

export function ModerationAddForm({ accounts, accountId: initialAccount, onResolveMedia, onEnable }: Props) {
  const router = useRouter();
  const [accountId, setAccountId] = useState(initialAccount);
  const [url, setUrl] = useState('');
  const [media, setMedia] = useState<Media | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function conferir() {
    setBusy(true);
    setError('');
    const found = await onResolveMedia(accountId, url);
    if (found) setMedia(found);
    else {
      setMedia(null);
      setError('Não achei essa publicação. Confira o link, ou rode a sincronização se o post for recente.');
    }
    setBusy(false);
  }

  async function ativar() {
    setBusy(true);
    setError('');
    const res = await onEnable(accountId, url);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setUrl('');
    setMedia(null);
    router.refresh();
  }

  return (
    <Card className="max-w-2xl gap-5 p-6">
      <AccountField accounts={accounts} value={accountId} onChange={id => { setAccountId(id); setMedia(null); setError(''); }} />
      <div className="space-y-1.5">
        <Label htmlFor="mod-url">Link da publicação</Label>
        <div className="flex flex-wrap gap-2">
          <Input
            id="mod-url"
            value={url}
            onChange={e => { setUrl(e.target.value); setMedia(null); setError(''); }}
            className="min-w-48 flex-1"
            placeholder="https://www.instagram.com/p/..."
          />
          <Button type="button" variant="outline" onClick={conferir} disabled={busy || !accountId || !url.trim()}>
            {busy ? 'Buscando...' : 'Conferir'}
          </Button>
          <Button type="button" onClick={ativar} disabled={busy || !media}>Ativar moderação</Button>
        </div>
        {media && (
          <p className="text-sm text-muted-foreground">
            Publicação encontrada:{' '}
            <a href={media.permalink} target="_blank" rel="noreferrer" className="underline">{media.permalink}</a>
            {media.caption ? ` - ${media.caption.slice(0, 60)}` : ''}
          </p>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    </Card>
  );
}
