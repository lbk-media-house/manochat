import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createHmac, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { NextRequest } from 'next/server';
import { accounts, db, events, keywords, settings } from '@/lib/db';
import { decrypt } from '@/lib/crypto';
import { syncMedia, validateAccounts } from '@/lib/ig/maintenance';
import { POST } from '@/app/api/webhook/meta/route';
import { GET as health } from '@/app/api/health/route';
import { rotateToken, saveTestVisitors } from '@/app/(admin)/settings/actions';
import { processEvent } from '@/worker/handlers/process-event';
import { eq, sql } from 'drizzle-orm';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { role: 'admin' } })) }));
const queue = vi.hoisted(() => vi.fn());
vi.mock('@/lib/queue/boss', () => ({ QUEUE_PROCESS_EVENT: 'test', getBoss: async () => ({ send: queue }) }));

const owner = { id: '9007199254740993', username: 'conta_exemplo' };
const visitor = '42';
const secret = randomBytes(32).toString('hex');
const request = vi.fn();
const account = async () => (await db.select().from(accounts))[0];
function setup(login = 'unified', assets = [owner], mode = 'test') {
  // O cadastro usa o banco descartável e um transporte sem acesso à rede externa.
  return spawnSync(process.execPath, ['--import','tsx','-e',`
    global.fetch = async (url) => {
      if (url.origin + url.pathname !== 'https://graph.facebook.com/v27.0/me/assigned_instagram_accounts') throw Error();
      return Response.json({data:${JSON.stringify(assets)}});
    };
    require('./scripts/setup.ts')
  `], {
    env: {
      NODE_ENV:'test', DOTENV_CONFIG_PATH:'/dev/null', DATABASE_URL:process.env.DATABASE_URL,
      MANOCHAT_MODE:mode, MANOCHAT_IG_LOGIN:login, MASTER_KEY:process.env.MASTER_KEY,
      META_APP_ID:'10002', IG_WEBHOOK_VERIFY_TOKEN:secret, IG_ACCESS_TOKEN:'synthetic',
      ADMIN_EMAIL:'admin@example.org', ADMIN_PASSWORD:randomBytes(24).toString('hex')
    },
    encoding:'utf8',timeout:12000
  });
}

beforeEach(async () => {
  vi.stubEnv('MANOCHAT_MODE','test');
  vi.stubEnv('MANOCHAT_IG_LOGIN','unified');
  vi.stubEnv('MASTER_KEY',randomBytes(32).toString('hex'));
  vi.stubEnv('META_APP_SECRET',secret);
  vi.stubGlobal('fetch',request.mockReset());
  queue.mockClear();
  await db.delete(accounts);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await db.delete(accounts);
});

it('recusa contas múltiplas no cadastro e impede a troca do login sobre a mesma instalação', async () => {
  expect(setup('unified',[owner,{...owner,id:'100'}]).status).toBe(1);
  expect(await account()).toBeUndefined();
  expect(setup().status).toBe(0);
  const row = await account();
  expect(row).toMatchObject({igLogin:'unified',igUserId:owner.id,testVisitorIds:[],testReplies:false});
  expect(decrypt(row.igAccessToken)).toBe('synthetic');
  expect(setup('instagram').status).toBe(1);
  expect(await account()).toEqual(row);
  vi.stubEnv('MANOCHAT_IG_LOGIN','instagram');
  await expect(validateAccounts()).rejects.toThrow();
  await expect(rotateToken(row.id,'outro')).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});

it('valida a troca, a saúde e a leitura de mídia sem compartilhar credenciais entre logins', async () => {
  expect(setup().status).toBe(0);
  const row = await account();
  request.mockResolvedValueOnce(Response.json({data:[{...owner,id:'101'}]}))
    .mockResolvedValueOnce(Response.json({data:[owner]}))
    .mockResolvedValueOnce(Response.json({data:[owner]}))
    .mockResolvedValueOnce(Response.json({data:[]}));
  await expect(rotateToken(row.id,'outro')).rejects.toThrow();
  expect(await account()).toEqual(row);
  await rotateToken(row.id,'substituto');
  expect(decrypt((await account()).igAccessToken)).toBe('substituto');
  await syncMedia();
  const [url, options] = request.mock.calls[3];
  expect(url.origin + url.pathname).toBe('https://graph.facebook.com/v27.0/' + owner.id + '/media');
  expect(options.headers.Authorization).toBe('Bearer substituto');
  await db.execute(sql`insert into ops_heartbeat values ('worker',now()) on conflict (name) do update set at = now()`);
  try {
    expect((await health()).status).toBe(200);
    vi.stubEnv('MANOCHAT_IG_LOGIN','instagram');
    expect((await health()).status).toBe(503);
  } finally {
    await db.execute(sql`delete from ops_heartbeat where name = 'worker'`);
  }
});

it('processa uma única DM autorizada com webhook assinado, mesmo com entrega repetida', async () => {
  expect(setup().status).toBe(0);
  const {id} = await account();
  await db.insert(keywords).values({accountId:id,primaryTerm:'guia',dmMessage:'Resposta'});
  expect(await saveTestVisitors(id,{ids:visitor,replies:true,revision:0})).toBe(true);
  await new Promise(resolve => setTimeout(resolve, 5));
  const messaging = [visitor, '43'].map(sender => ({sender:{id:sender},recipient:{id:owner.id},
    timestamp:Date.now(),message:{mid:'mid_' + sender,text:'guia'}}));
  const body = JSON.stringify({object:'instagram',entry:[{id:owner.id,messaging}]});
  const post = (key: string) => POST(new NextRequest('http://localhost/api/webhook/meta',{method:'POST',body,
    headers:{'x-hub-signature-256':'sha256=' + createHmac('sha256',key).update(body).digest('hex')}}));
  expect((await post('invalido')).status).toBe(403);
  vi.stubEnv('MANOCHAT_IG_LOGIN','instagram');
  await post(secret);
  expect(await db.select().from(events)).toHaveLength(0);
  vi.stubEnv('MANOCHAT_IG_LOGIN','unified');
  await post(secret);
  await post(secret);
  expect(queue).toHaveBeenCalledTimes(1);
  request.mockResolvedValueOnce(Response.json({message_id:'resposta'}));
  for (const event of await db.select().from(events)) await processEvent(event.id);
  expect(request).toHaveBeenCalledTimes(1);
  const [url,init] = request.mock.calls[0];
  expect(url).toBe('https://graph.facebook.com/v27.0/' + owner.id + '/messages');
  expect(JSON.parse(init.body).recipient).toEqual({id:visitor});
  expect(await db.select().from(events)).toMatchObject([{status:'matched_sent',metaDmMessageId:'resposta'}]);
});

it('cadastra todas as contas do token no ambiente real e mantém as existentes ao repetir o instalador', async () => {
  const second = {id:'100',username:'segunda_conta'};
  expect(setup('unified',[owner,second],'live').status).toBe(0);
  const rows = await db.select().from(accounts);
  expect(rows.map(row => row.igUserId).sort()).toEqual([second.id,owner.id].sort());
  for (const row of rows) {
    expect(row).toMatchObject({isActive:true,testVisitorIds:null,metaAppId:'10002',webhookVerifyToken:secret});
    expect(decrypt(row.igAccessToken)).toBe('synthetic');
    expect(row.validatedAt).toBeInstanceOf(Date);
  }
  expect(await db.select().from(settings)).toHaveLength(2);
  expect(await db.select().from(keywords)).toHaveLength(0);
  expect(setup('unified',[owner],'live').status).toBe(0);
  expect(await db.select().from(accounts)).toEqual(rows);
  // Uma única conta fora do padrão da instalação impede o início.
  await db.update(accounts).set({igLogin:'instagram'}).where(eq(accounts.igUserId,second.id));
  expect(setup('unified',[owner],'live').status).toBe(1);
});
