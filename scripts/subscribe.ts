import 'dotenv/config';
import { subscribeAccounts } from '@/lib/ig/maintenance';

const comments = process.env.MANOCHAT_MODE !== 'test' || process.argv[2] === '--comments';
subscribeAccounts(comments).then(() => {
  console.log(comments ? 'A Meta confirmou a inscrição em comentários e mensagens.' : 'A Meta confirmou a inscrição em mensagens.');
  process.exit(0);
}).catch(() => {
  console.error('Inscrição recusada em pelo menos uma conta. Confira cada conta em Configurações, o token e as permissões em docs/meta.md.');
  process.exit(1);
});
