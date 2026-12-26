'use server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { acceptInvite, newPassword } from '@/lib/team';

const fields = z.object({ name: z.string().trim().min(1).max(80), password: newPassword });

/** Devolve o que impediu o cadastro e o nome, para a pessoa não digitar de novo. Com sucesso, segue para o login. */
export async function join(code: string, _: unknown, form: FormData) {
  const parsed = fields.safeParse(Object.fromEntries(form));
  const refuse = (problem: string) => ({ problem, name: String(form.get('name') ?? '').slice(0, 80) });
  if (!parsed.success) return refuse('Informe seu nome e uma senha com 14 a 72 caracteres. Acentos e emojis contam mais de um.');
  // O erro do banco traz o e-mail e o hash da senha. Ele não pode chegar ao log do servidor.
  const accepted = await acceptInvite(String(code), parsed.data.name, parsed.data.password).catch(() => null);
  if (accepted === null) return refuse('Não foi possível criar o acesso agora. Tente de novo.');
  if (!accepted) return refuse('Este convite não vale mais. Peça outro a quem administra o painel.');
  redirect('/login');
}
