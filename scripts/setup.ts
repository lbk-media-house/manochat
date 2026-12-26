import 'dotenv/config';
import {z} from 'zod';
import bcrypt from 'bcryptjs';
import {sql} from 'drizzle-orm';
import {db, accounts, accountDays, igMedia, users, settings, keywords} from '@/lib/db';
import {encrypt, decrypt} from '@/lib/crypto';
import {instagramLogin, LoginConfigError} from '@/lib/ig/login';
import {identify, identifyAll, tokenRefreshEnabled, RefreshConfigError} from '@/lib/ig/connection';
import {readRetention, RetentionConfigError} from '@/worker/retention';
import {demoMetrics} from './demo-data';
import {saveButtons} from '@/lib/links';

async function setup() {
  readRetention(process.env);
  tokenRefreshEnabled();
  const mode = z.enum(['demo','live','test']).parse(process.env.MANOCHAT_MODE);
  const demo = mode === 'demo';
  const igLogin = instagramLogin();
  if (demo && igLogin !== 'instagram') throw new LoginConfigError('A demonstração dispensa login unificado.');
  const key = z.string().regex(/^[a-f0-9]{64}$/i).parse(process.env.MASTER_KEY);
  const verify = z.string().min(32).parse(process.env.IG_WEBHOOK_VERIFY_TOKEN);
  const appId = demo ? 'demo' : z.string().regex(/^\d+$/).parse(process.env.META_APP_ID);
  const rows = await db.select().from(accounts);
  // Várias contas dividem o app, o login e o modo. Demonstração e teste atendem uma só.
  if ((mode !== 'live' && rows.length > 1) || rows.some(row => row.metaAppId !== appId || row.igLogin !== igLogin ||
      (row.testVisitorIds !== null) !== (mode === 'test') || (row.igUserId === 'demo') !== demo)) {
    throw new LoginConfigError('Esta base já está associada a outra instalação. Confira o app, o login e o modo.');
  }
  for (const row of rows) decrypt(row.igAccessToken);
  const newToken = process.env.IG_ACCESS_TOKEN?.trim();
  const token = demo ? crypto.randomUUID() : newToken;
  const identities = rows.length || !token ? [] : demo ? [{ user_id: 'demo', username:'conta_exemplo' }] :
    mode === 'test' ? [await identify(token)] : await identifyAll(token);
  // Na instalação real, a primeira conta também pode entrar depois, pelo painel.
  if (mode !== 'live' && !rows.length && !identities.length) throw new Error('Token inicial necessário');
  const admin = await db.select({id:users.id}).from(users).limit(1);
  await db.transaction(async tx => {
    if (!admin.length) {
      const email = z.string().email().parse(process.env.ADMIN_EMAIL).toLowerCase();
      const password = z.string().min(14).refine(v=>Buffer.byteLength(v)<=72).parse(process.env.ADMIN_PASSWORD);
      if (password === key) throw new Error('Use valores independentes');
      await tx.insert(users).values({email, name:'Administrador', role:'admin', passwordHash:await bcrypt.hash(password,12)});
    }
    for (const identity of identities) {
      const [account] = await tx.insert(accounts).values({igLogin, igUserId:identity.user_id,
        igUsername:identity.username, igAccessToken:encrypt(token!), tokenExpiresAt:null, validatedAt:new Date(),
        testVisitorIds:mode === 'test' ? [] : null, metaAppId:appId, webhookVerifyToken:verify}).returning();
      await tx.insert(settings).values({accountId:account.id});
      if (demo) {
        const [rule] = await tx.insert(keywords).values({accountId:account.id, primaryTerm:'guia',
          dmMessage:'Oi, {username}! Seu guia de exemplo está pronto.', fuzzyEnabled:false}).returning();
        await saveButtons(tx, account.id, rule.id, [{title:'Abrir o guia', url:'https://example.org/guia'}]);
        const {media, days} = demoMetrics(account.id);
        await tx.insert(igMedia).values(media);
        await tx.insert(accountDays).values(days);
      }
    }
    if (rows.some(row => row.webhookVerifyToken !== verify)) await tx.update(accounts).set({webhookVerifyToken:verify});
    await tx.execute(sql`create table if not exists ops_heartbeat (name text primary key, at timestamptz not null default now())`);
  });
}
setup().then(()=>{console.log('Cadastro inicial verificado.');process.exit(0)}).catch((error:unknown)=>{
  if (error instanceof RetentionConfigError || error instanceof RefreshConfigError || error instanceof LoginConfigError) {
    console.error(error.message);
    process.exit(1);
  }
  const fields = error instanceof z.ZodError ? ' Confira os formatos do cadastro, chaves e dados do app.' : '';
  console.error('Não foi possível iniciar. Confira o modo, a base, as chaves e o acesso ao Instagram.' + fields);
  process.exit(1);
});
