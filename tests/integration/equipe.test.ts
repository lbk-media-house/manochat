import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import bcrypt from 'bcryptjs';
import { eq, sql } from 'drizzle-orm';
import { db, invites, readKeys, users, type Role } from '@/lib/db';
import { createReadKey, refuseReader } from '@/lib/api/read-keys';
import { authOptions } from '@/lib/auth';
import { tokenUser } from '@/lib/token-user';
import { acceptInvite, changeMember, createInvite, findInvite } from '@/lib/team';
import * as team from '@/app/(admin)/settings/team/actions';
import * as keys from '@/app/(admin)/settings/keys/actions';
import * as settings from '@/app/(admin)/settings/actions';
import * as security from '@/app/(admin)/settings/security-actions';
import * as rules from '@/app/(admin)/keywords/actions';
import * as events from '@/app/(admin)/events/actions';
import * as moderation from '@/app/(admin)/moderation/actions';
import * as inbox from '@/app/(admin)/inbox/actions';
import { join } from '@/app/invite/[token]/actions';

let session: unknown = null;
vi.mock('next-auth', () => ({ getServerSession: async () => session }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: (path: string) => { throw new Error('ir para ' + path); } }));

const password = 'uma-senha-de-teste';
const person = async (email: string, role: Role) => (await db.insert(users).values({ email, role, passwordHash: 'x' }).returning())[0];
const form = (values: Record<string, string>) => { const data = new FormData(); for (const [key, value] of Object.entries(values)) data.set(key, value); return data; };
const roleOf = async (id: string) => (await db.select().from(users).where(eq(users.id, id)))[0]?.role ?? null;
let admin: Awaited<ReturnType<typeof person>>;

beforeEach(async () => {
  await db.delete(readKeys); await db.delete(users);
  vi.stubEnv('NEXTAUTH_URL', 'https://painel.example.org');
  admin = await person('admin@example.org', 'admin');
  session = { user: admin };
});
afterAll(async () => { vi.unstubAllEnvs(); await db.delete(readKeys); await db.delete(users); });

it('o convite cria o acesso com o e-mail e o papel escolhidos, uma vez só', async () => {
  const { email, link } = await team.invite(form({ email: ' Pessoa@Example.org ', role: 'member' }));
  expect(email).toBe('pessoa@example.org');
  expect(link).toMatch(/^https:\/\/painel\.example\.org\/invite\/[\w-]{43}$/);
  const code = link!.split('/').at(-1)!;
  expect(JSON.stringify(await db.select().from(invites))).not.toContain(code);
  expect(await findInvite(code)).toEqual({ email, role: 'member' });

  // Campos a mais no formulário não mudam o convite.
  await expect(join(code, null, form({ name: ' Pessoa ', password, role: 'admin', email: 'outra@example.org' }))).rejects.toThrow('ir para /login');
  const [created] = await db.select().from(users).where(eq(users.email, email));
  expect(created).toMatchObject({ role: 'member', name: 'Pessoa', totpEnabled: false });
  expect(await bcrypt.compare(password, created.passwordHash)).toBe(true);
  expect((await join(code, null, form({ name: 'Outra', password }))).problem).toMatch(/não vale mais/);
  expect(await db.$count(users)).toBe(2);
});

it('dois cadastros ao mesmo tempo criam um acesso', async () => {
  const code = (await createInvite('pessoa@example.org', 'member', admin.id))!;
  expect((await Promise.all([acceptInvite(code, 'A', password), acceptInvite(code, 'B', password)])).sort()).toEqual([false, true]);
  expect(await db.$count(users)).toBe(2);
});

it('recusa convite vencido, trocado, cancelado ou inventado', async () => {
  const old = (await createInvite('pessoa@example.org', 'member', admin.id))!;
  const code = (await createInvite('pessoa@example.org', 'admin', admin.id))!;
  expect(await findInvite(old)).toBeNull();
  expect(await findInvite(code)).toMatchObject({ role: 'admin' });
  await db.update(invites).set({ expiresAt: sql`now()` });
  expect(await findInvite(code)).toBeNull();
  expect(await acceptInvite(code, 'A', password)).toBe(false);
  const canceled = (await createInvite('pessoa@example.org', 'admin', admin.id))!;
  await team.cancelInvite((await db.select().from(invites))[0].id);
  for (const value of [canceled, '', 'x', "' or 1=1", '\0', 'é'.repeat(5000)]) expect(await acceptInvite(value, 'A', password), value.slice(0, 9)).toBe(false);
  expect(await db.$count(users)).toBe(1);
});

it('não convida quem já tem acesso nem troca a senha de alguém', async () => {
  expect(await team.invite(form({ email: 'ADMIN@example.org', role: 'member' }))).toEqual({ email: 'admin@example.org', link: null });
  const code = (await createInvite('pessoa@example.org', 'admin', admin.id))!;
  const existing = await person('pessoa@example.org', 'member');
  expect(await acceptInvite(code, 'A', password)).toBe(false);
  expect((await db.select().from(users).where(eq(users.id, existing.id)))[0]).toEqual(existing);
  for (const values of [{ email: 'sem-arroba', role: 'member' }, { email: 'a@example.org', role: 'dono' }, { email: 'a@example.org' }] as Record<string, string>[]) {
    await expect(team.invite(form(values))).rejects.toThrow();
  }
});

it('exige nome e uma senha que o bcrypt lê inteira', async () => {
  const code = (await createInvite('pessoa@example.org', 'member', admin.id))!;
  for (const values of [{ name: ' ', password }, { name: 'A', password: 'curta' }, { name: 'A', password: 'é'.repeat(37) }, { name: 'A' }] as Record<string, string>[]) {
    expect((await join(code, null, form(values))).problem).toMatch(/14 a 72/);
  }
  expect(await findInvite(code)).not.toBeNull();
});

it('remover alguém encerra a sessão aberta e mudar o papel vale na hora', async () => {
  const member = await person('pessoa@example.org', 'member');
  const read = async () => (await authOptions.callbacks!.session!({ session: { expires: 'x' }, token: { sub: member.id } } as never) as { user?: { role: Role } }).user;
  expect(await read()).toEqual({ id: member.id, email: member.email, name: null, role: 'member' });
  await team.updateMember(member.id, 'admin');
  expect((await read())?.role).toBe('admin');
  await team.updateMember(member.id, null);
  expect(await read()).toBeUndefined();
  for (const token of [null, {}, { sub: '' }, { sub: 'x' }, { sub: crypto.randomUUID() }]) expect(await tokenUser(token)).toBeNull();
});

it('ninguém muda o próprio acesso, e duas remoções cruzadas deixam uma pessoa administrando', async () => {
  await team.updateMember(admin.id, null);
  await team.updateMember(admin.id, 'member');
  // O banco trata o ID em maiúsculas como o mesmo.
  await team.updateMember(admin.id.toUpperCase(), 'member');
  await team.updateMember(admin.id.toUpperCase(), null);
  expect(await roleOf(admin.id)).toBe('admin');
  for (let i = 0; i < 10; i++) {
    const other = await person(`outra${i}@example.org`, 'admin');
    const done = await Promise.all([changeMember(admin.id, other.id, null), changeMember(other.id, admin.id, null)]);
    expect(done.filter(Boolean)).toHaveLength(1);
    expect(await db.$count(users, eq(users.role, 'admin'))).toBe(1);
    if (await roleOf(admin.id) === null) admin = other;
  }
});

it('quem perdeu o papel não altera a equipe com uma tela antiga', async () => {
  const [former, member] = [await person('antiga@example.org', 'member'), await person('pessoa@example.org', 'member')];
  expect(await changeMember(former.id, member.id, 'admin')).toBe(false);
  expect(await roleOf(member.id)).toBe('member');
});

it('um convite que sobrou não devolve o acesso de quem saiu', async () => {
  // Refeito no instante do aceite, o convite fica aberto para quem já entrou.
  const code = (await createInvite('pessoa@example.org', 'admin', admin.id))!;
  const member = await person('pessoa@example.org', 'member');
  await team.updateMember(member.id, null);
  expect(await acceptInvite(code, 'Volta', password)).toBe(false);
  expect(await roleOf(member.id)).toBeNull();
});

it('sem resposta do banco, nega o acesso sem derrubar a sessão nem mostrar o cadastro', async () => {
  const code = (await createInvite('pessoa@example.org', 'member', admin.id))!;
  // O PostgreSQL recusa o caractere nulo, e o erro dele traz os valores enviados.
  expect((await join(code, null, form({ name: 'a\0b', password }))).problem).toMatch(/Tente de novo/);
  expect(await findInvite(code)).not.toBeNull();
  const select = vi.spyOn(db, 'select').mockImplementation(() => { throw new Error('banco fora'); });
  const read = await authOptions.callbacks!.session!({ session: { expires: 'x' }, token: { sub: admin.id } } as never) as { user?: object };
  select.mockRestore();
  expect(read.user).toBeUndefined();
});

it('o que a pessoa criou deixa de valer quando ela sai da administração', async () => {
  const other = await person('outra@example.org', 'admin');
  const reads = async (key: string) => (await refuseReader(new Request('https://x.example', { headers: { authorization: 'Bearer ' + key } })))?.status ?? 200;
  for (const role of ['member', null] as const) {
    await db.update(users).set({ role: 'admin' }).where(eq(users.id, other.id));
    const [code, key, mine] = [(await createInvite('volta@example.org', 'admin', other.id))!, await createReadKey('dela', 30, other.id), await createReadKey('minha', 30, admin.id)];
    expect([await reads(key), await reads(mine)]).toEqual([200, 200]);
    // Mesmo antes da limpeza, o uso já confere o papel.
    await db.update(users).set({ role: 'member' }).where(eq(users.id, other.id));
    expect([await findInvite(code), await reads(key)]).toEqual([null, 401]);
    await db.update(users).set({ role: 'admin' }).where(eq(users.id, other.id));
    await team.updateMember(other.id, role);
    expect(await acceptInvite(code, 'Volta', password)).toBe(false);
    expect([await reads(key), await reads(mine)]).toEqual([401, 200]);
    expect([await db.$count(invites), await db.$count(readKeys, eq(readKeys.name, 'dela'))]).toEqual([0, 0]);
  }
  // Chaves anteriores à equipe não têm autoria e continuam valendo.
  const old = await createReadKey('antiga', 30, admin.id);
  await db.update(readKeys).set({ createdBy: null });
  expect(await reads(old)).toBe(200);
});

const run = (action: unknown) => (action as (...args: unknown[]) => Promise<unknown>)(crypto.randomUUID(), new FormData(), '');
it('sem sessão, nenhuma ação do painel roda', async () => {
  session = null;
  for (const [name, action] of [team, keys, settings, security, rules, events, moderation, inbox].flatMap(module => Object.entries(module))) {
    await expect(run(action), name).rejects.toThrow('unauthorized');
  }
});

it('a colaboração não alcança contas, ajustes, chaves nem equipe', async () => {
  session = { user: await person('pessoa@example.org', 'member') };
  const actions = [team, keys, settings].flatMap(module => Object.entries(module));
  expect(actions.length).toBeGreaterThan(10);
  for (const [name, action] of actions) await expect(run(action), name).rejects.toThrow('forbidden');
  for (const [name, action] of [rules, events, moderation, inbox].flatMap(module => Object.entries(module))) {
    await run(action).catch(error => expect(String(error), name).not.toMatch(/forbidden|unauthorized/));
  }
});
