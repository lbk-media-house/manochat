'use client';

import { useState, useTransition } from 'react';
import { Send } from 'lucide-react';
import { sendReply } from '@/app/(admin)/inbox/actions';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { replyFits } from '@/lib/dm-text';

export function ReplyForm({ accountId, conversationId, until }: { accountId: string; conversationId: string; until: string }) {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();
  const long = !replyFits(text.trim());
  const send = () => start(async () => {
    setSent(false);
    const refusal = await sendReply(accountId, conversationId, text).catch(() => 'Não deu para confirmar o envio. Confira a conversa no Instagram antes de repetir.');
    setProblem(refusal);
    if (refusal === null) { setText(''); setSent(true); }
  });
  return (
    <form action={send} className="space-y-3 border-t border-border pt-4">
      <Label htmlFor="reply">Sua resposta</Label>
      <Textarea id="reply" rows={3} required value={text} disabled={pending} aria-invalid={long} aria-describedby="reply-help" onChange={event => { setText(event.target.value); setSent(false); }} />
      <p id="reply-help" className="text-sm text-pretty text-muted-foreground">Dá para responder por aqui até {until}.</p>
      {long && <p role="alert" className="text-sm text-destructive">Use até 1.000 caracteres. Acentos e emojis ocupam mais.</p>}
      {problem && <p role="alert" className="text-sm text-pretty text-destructive">{problem}</p>}
      {sent && <p role="status" className="text-sm text-pretty">Mensagem enviada. Ela pode levar alguns segundos para aparecer acima.</p>}
      <Button type="submit" disabled={pending || long || !text.trim()}><Send /> {pending ? 'Enviando' : 'Enviar'}</Button>
    </form>
  );
}
