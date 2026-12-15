import 'dotenv/config';
import { validateAccount } from '@/lib/ig/maintenance';
import { subscribeAccount } from '@/lib/ig/connection';

async function subscribe() {
  const { account, token } = await validateAccount();
  await subscribeAccount(account.igUserId, token);
}
subscribe().then(() => {
  console.log('A Meta confirmou a inscrição em comentários e mensagens.');
  process.exit(0);
}).catch(() => {
  console.error('Inscrição recusada. Confira a conta, o token e as permissões em docs/meta.md.');
  process.exit(1);
});
