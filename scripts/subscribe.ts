import 'dotenv/config';
import { validateAccount } from '@/lib/ig/maintenance';
import { subscribeAccount } from '@/lib/ig/connection';

const comments = process.env.MANOCHAT_MODE !== 'test' || process.argv[2] === '--comments';
async function subscribe() {
  const { account, token } = await validateAccount();
  await subscribeAccount(account.igUserId, token, comments);
}
subscribe().then(() => {
  console.log(comments ? 'A Meta confirmou a inscrição em comentários e mensagens.' : 'A Meta confirmou a inscrição em mensagens.');
  process.exit(0);
}).catch(() => {
  console.error('Inscrição recusada. Confira a conta, o token e as permissões em docs/meta.md.');
  process.exit(1);
});
