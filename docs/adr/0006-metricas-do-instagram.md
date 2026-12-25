# 0006. Métricas do Instagram no próprio banco

Decisão aceita.

O ManoChat lê as métricas na API oficial do Instagram com o token já cadastrado e guarda os números no PostgreSQL da instalação. Nenhum serviço intermediário recebe os dados. A leitura acontece no worker, junto da sincronização de publicações. Abrir a tela não consulta a Meta. O painel continua funcionando quando a API está fora do ar ou no limite.

**Total e novos seguidores ficam em colunas separadas.** O campo `followers_count` traz o total do momento e é gravado uma vez por dia. A métrica `follower_count` traz quem começou a seguir em cada dia e [não subtrai quem saiu](https://developers.facebook.com/documentation/instagram-platform/api-reference/instagram-user/insights). Usar a segunda para reconstruir totais antigos inflaria o histórico. No login unificado, `active_follower_count` completa os dias sem registro, sem substituir o que já foi observado. O login direto não oferece essa métrica, então o histórico começa na primeira leitura.

**Ausência não vira zero.** A Meta omite curtidas ocultas e devolve uma lista vazia quando não tem o dado. O banco guarda nulo e o painel mostra um traço.

**A permissão de métricas é opcional.** Seguidores, curtidas e comentários vêm de campos básicos. Quando a Meta recusa as métricas da conta, a leitura para, a tela explica o que falta e as respostas continuam. A próxima sincronização tenta de novo.

**A leitura é limitada.** Cada ciclo lê até 200 publicações por conta, com 50 reservadas para as que esperam há mais tempo. As dos últimos 30 dias são relidas a cada ciclo e as demais, uma vez por semana. O ciclo para ao receber um código de limite da Meta, depois de falhas seguidas ou quando a conta é desconectada, e continua no próximo. Uma falha só conta como leitura feita quando outra publicação responde depois dela. Uma conta com milhares de publicações leva vários ciclos para completar a primeira leitura.

O alcance não é somado entre publicações, porque a API não informa quantas pessoas se repetem. A migração 0013 só acrescenta campos opcionais e uma tabela.
