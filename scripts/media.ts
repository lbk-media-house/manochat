import 'dotenv/config';
import { syncMedia } from '@/lib/ig/maintenance';
syncMedia().then(()=>{console.log('Publicações atualizadas.');process.exit(0)})
  .catch(()=>{console.error('Confira a conexão e as permissões de mídia na Meta.');process.exit(1)});
