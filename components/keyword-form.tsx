'use client';
import { AccountField, type AccountOption } from '@/components/account-select';
import { IntentModeField } from '@/components/intent-settings';
import type { IntentMode } from '@/lib/intent/types';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { ButtonFields, type DmButton } from '@/components/button-fields';
import { StepFields, stepsFit, type Steps } from '@/components/step-fields';
import { dmFits } from '@/lib/dm-text';
import { NEXT_POST } from '@/lib/next-post';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';

interface Props {
  /** A próxima publicação só é reconhecida em uma instalação conectada. */
  canWait: boolean;
  /** Só na criação. Uma regra salva não muda de conta. */
  accounts?: AccountOption[];
  accountId: string;
  initial?: { id?: string; intentMode: IntentMode | null; primaryTerm: string; variations: string[]; dmMessage: string; replyText: string | null; isActive: boolean; fuzzyEnabled: boolean; mediaId: string | null; mediaPermalink?: string | null; buttons: DmButton[] } & Steps;
  onSubmit: (data: { intentMode: string | null; primaryTerm: string; variations: string[]; dmMessage: string; replyText: string | null; isActive: boolean; fuzzyEnabled: boolean; mediaId: string | null; buttons: DmButton[]; accountId?: string; wasWaiting?: boolean } & Steps) => Promise<void>;
  onResolveMedia: (accountId: string, url: string) => Promise<{ id: string; permalink: string; caption: string | null } | null>;
}

export function KeywordForm({ canWait, accounts, accountId: initialAccount, initial, onSubmit, onResolveMedia }: Props) {
  const router = useRouter();
  const [accountId, setAccountId] = useState(initialAccount);
  const [primary, setPrimary] = useState(initial?.primaryTerm ?? '');
  const [variations, setVariations] = useState<string[]>(initial?.variations ?? []);
  const [varInput, setVarInput] = useState('');
  const [dm, setDm] = useState(initial?.dmMessage ?? '');
  const [buttons, setButtons] = useState<DmButton[]>(initial?.buttons ?? []);
  const tooLong = !dmFits(dm.trim(), buttons.length > 0);
  const [steps, setSteps] = useState<Steps>({ opening: initial?.opening ?? null, follow: initial?.follow ?? null, second: initial?.second ?? null });
  const blocked = tooLong || !stepsFit(steps);
  const [reply, setReply] = useState(initial?.replyText ?? '');
  const [fuzzy, setFuzzy] = useState(initial?.fuzzyEnabled ?? true);
  const [active, setActive] = useState(initial?.isActive ?? true);
  const [saving, setSaving] = useState(false);
  const [scope, setScope] = useState<'all' | 'post' | 'next'>(initial?.mediaId === NEXT_POST ? 'next' : initial?.mediaId ? 'post' : 'all');
  const [mediaUrl, setMediaUrl] = useState(initial?.mediaPermalink ?? '');
  const [media, setMedia] = useState<{ id: string; permalink: string; caption: string | null } | null>(
    initial?.mediaId && initial.mediaId !== NEXT_POST ? { id: initial.mediaId, permalink: initial.mediaPermalink ?? '', caption: null } : null
  );
  const [mediaError, setMediaError] = useState('');
  const [resolving, setResolving] = useState(false);

  function addVar() {
    const v = varInput.trim();
    if (v && !variations.includes(v)) setVariations([...variations, v]);
    setVarInput('');
  }

  async function resolve() {
    setResolving(true);
    setMediaError('');
    const found = await onResolveMedia(accountId, mediaUrl);
    if (found) {
      setMedia(found);
    } else {
      setMedia(null);
      setMediaError('Não achei essa publicação. Confira o link, ou rode a sincronização se o post for recente.');
    }
    setResolving(false);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!accountId || blocked) return;
    if (scope === 'post' && !media) {
      setMediaError('Escolha a publicação antes de salvar.');
      return;
    }
    const intentMode = new FormData(e.currentTarget).get('intentMode');
    if (typeof intentMode !== 'string') return;
    setSaving(true);
    await onSubmit({
      primaryTerm: primary, variations, dmMessage: dm, replyText: reply || null,
      isActive: active, fuzzyEnabled: fuzzy, intentMode: intentMode === 'inherit' ? null : intentMode,
      mediaId: scope === 'post' ? media!.id : scope === 'next' ? NEXT_POST : null,
      buttons: buttons.map(({ id, title, url }) => ({ id, title, url })),
      ...steps,
      ...(accounts ? { accountId } : { wasWaiting: initial?.mediaId === NEXT_POST })
    });
    router.push('/keywords');
  }

  return (
    <Card className="max-w-2xl gap-0 p-6">
      <form onSubmit={submit} className="space-y-5">
        {accounts && <AccountField accounts={accounts} value={accountId} disabled={resolving}
          onChange={id => { setAccountId(id); setMedia(null); setMediaError(''); }} />}
        <div className="space-y-1.5">
          <Label htmlFor="kw-primary">Palavra principal</Label>
          <Input id="kw-primary" maxLength={200} value={primary} onChange={e=>setPrimary(e.target.value)} required placeholder="preço" />
        </div>

        <div className="space-y-1.5">
          <Label id="kw-scope-label">Onde essa palavra vale</Label>
          <RadioGroup aria-labelledby="kw-scope-label" className="flex flex-wrap gap-4" value={scope}
            onValueChange={v=>setScope(v === 'post' || v === 'next' ? v : 'all')}>
            <Label className="font-normal"><RadioGroupItem value="all" />Todos os posts</Label>
            <Label className="font-normal"><RadioGroupItem value="post" />Uma publicação</Label>
            {(canWait || scope === 'next') && <Label className="font-normal"><RadioGroupItem value="next" />Próxima publicação</Label>}
          </RadioGroup>
          {scope === 'next' && <p className="text-sm text-pretty text-muted-foreground">A regra fica presa ao primeiro post ou reel que você publicar depois de salvar. Uma nova alteração recomeça a espera.</p>}
        </div>

        {scope === 'post' && (
          <div className="space-y-1.5">
            <Label htmlFor="kw-media">Link da publicação</Label>
            <div className="flex gap-2">
              <Input id="kw-media" value={mediaUrl} onChange={e=>{setMediaUrl(e.target.value); setMedia(null); setMediaError('');}} className="flex-1" placeholder="https://www.instagram.com/p/..." />
              <Button type="button" variant="outline" onClick={resolve} disabled={resolving || !accountId || !mediaUrl.trim()}>
                {resolving ? 'Buscando...' : 'Conferir'}
              </Button>
            </div>
            {media && (
              <p className="text-sm text-muted-foreground">
                Publicação encontrada:{' '}
                <a href={media.permalink} target="_blank" rel="noreferrer" className="underline">{media.permalink}</a>
                {media.caption ? ` - ${media.caption.slice(0, 60)}` : ''}
              </p>
            )}
            {mediaError && <p className="text-sm text-destructive">{mediaError}</p>}
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="kw-variation">Variações / sinônimos</Label>
          <div className="flex gap-2">
            <Input id="kw-variation" maxLength={200} value={varInput} onChange={e=>setVarInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addVar();}}} className="flex-1" placeholder="Uma por vez" />
            <Button type="button" variant="outline" size="icon" aria-label="Adicionar variação" onClick={addVar}>+</Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {variations.map(v => (
              <Badge key={v} variant="secondary" className="h-auto max-w-full gap-1 whitespace-normal">
                <span className="min-w-0 [overflow-wrap:anywhere]">{v}</span>
                <button type="button" aria-label={`Remover ${v}`} onClick={()=>setVariations(variations.filter(x=>x!==v))} className="text-muted-foreground hover:text-destructive">×</button>
              </Badge>
            ))}
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="kw-dm">Mensagem DM</Label>
          <Textarea id="kw-dm" maxLength={4000} value={dm} onChange={e=>setDm(e.target.value)} required rows={3} placeholder="Texto da resposta" aria-describedby="kw-dm-help" aria-invalid={tooLong} />
          <p id="kw-dm-help" className="text-sm text-pretty text-muted-foreground">Escreva {'{username}'} onde quiser o nome de usuário de quem vai receber.</p>
          {tooLong && <p role="alert" className="text-sm text-pretty text-destructive">
            {buttons.length ? 'Com botões, a mensagem vai até 640 caracteres, e acentos e emojis ocupam mais. Encurte o texto.' : 'O Instagram aceita cerca de 1.000 caracteres. Encurte a mensagem.'}
          </p>}
        </div>
        <ButtonFields value={buttons} onChange={setButtons} />
        <StepFields value={steps} onChange={setSteps} />
        <div className="space-y-1.5">
          <Label htmlFor="kw-reply">Resposta pública (opcional)</Label>
          <Textarea id="kw-reply" maxLength={2000} value={reply} onChange={e=>setReply(e.target.value)} rows={2} placeholder="Texto do comentário" />
        </div>
        <IntentModeField initial={initial?.intentMode ?? null} allowInherit />
        <div className="flex flex-wrap gap-4">
          <Label className="font-normal"><Checkbox checked={fuzzy} onCheckedChange={v=>setFuzzy(v === true)} /> Tolerar erros de digitação</Label>
          <Label className="font-normal"><Checkbox checked={active} onCheckedChange={v=>setActive(v === true)} /> Ativo</Label>
        </div>
        <div className="flex gap-3 pt-2">
          <Button type="submit" disabled={saving || resolving || !accountId || blocked}>{saving ? 'Salvando...' : 'Salvar'}</Button>
          <Button type="button" variant="ghost" className="text-muted-foreground" onClick={()=>router.push('/keywords')}>Cancelar</Button>
        </div>
      </form>
    </Card>
  );
}
