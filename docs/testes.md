# Testar com visitantes autorizados

Para conhecer o painel sem enviar mensagens, use a [demonstração](instalacao.md). Para receber webhooks reais com uma lista de visitantes, instale o ambiente `test`. Ele começa sem visitantes, sem regras e sem permissão para enviar DMs.

## Antes de conectar

Reserve um app da Meta, um domínio HTTPS e credenciais próprios. Prefira uma conta profissional de teste. Se a conta profissional já atende pessoas, confira primeiro as permissões, o [roteamento das conversas](https://developers.facebook.com/documentation/business-messaging/instagram-messaging/features/conversation-routing) e o comportamento das outras integrações. A lista do ManoChat controla somente esta instalação. Outra integração pode receber a mesma mensagem, inclusive o código de identificação. Se houver dúvida sobre o impacto, mantenha a conta fora deste teste.

Siga as três primeiras etapas do [guia da Meta](meta.md). Para testar DMs com login unificado, escolha `unified` no instalador e conceda apenas `instagram_basic` e `instagram_manage_messages` para uma conta. No login direto, escolha `instagram` e use as permissões equivalentes. Use um banco novo e conserve os arquivos e as chaves de cada ambiente separadamente.

O convite de testador da Meta e a lista de visitantes do ManoChat têm funções diferentes. A conta profissional aceita o convite para obter a credencial. A lista local determina quem pode participar da conversa. Em desenvolvimento, verifique as funções permitidas pela Meta. A emissão do token não comprova a entrega de eventos de usuários reais. Confira os [requisitos de publicação dos webhooks](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup) antes de testar com público externo.

**Antes de inscrever a conta, confira o app que emitiu o token.** O ManoChat confirma a identidade da conta, mas não consegue distinguir dois tokens da mesma conta emitidos por apps diferentes. A inscrição usa o app associado ao token. Informar o ID do app de teste não impede uma alteração no app de produção se você usar a credencial errada.

1. Execute `bash install.sh test`. Aponte o proxy da homologação para `127.0.0.1:3002`. Confira `/api/health`, a conta no painel e o aviso **Envios desativados**. Ative o segundo fator.
2. Configure o webhook assinado no app de teste conforme a etapa 5 do guia, apenas para **messages**. Para inscrever a conta pelo servidor, use **`bash manage.sh test subscribe`**. O argumento `test` seleciona o ambiente de homologação. Sem ele, o comando opera na instalação normal.

## Identificar e autorizar

1. Em **Configurações > Visitantes de teste**, clique em **Gerar código de uso único**. Entregue o código em privado a um visitante de confiança. Ele deve enviar somente esse código por DM para a conta profissional.
2. Abra **Eventos > Visitante identificado**. Confira com a pessoa que foi ela quem enviou a mensagem. Copie o número da coluna **De**. O código expira em 10 minutos e só identifica o primeiro remetente válido. Outro convite ou uma mudança na lista cancela o anterior. A identificação por si só não habilita respostas.
3. Em **IDs autorizados**, cole um ID por linha, até 50, sem arroba. Se já conhece o identificador, use o valor exato de `sender.id` da mesma integração. Mantenha desmarcada a opção de DMs reais e clique em **Salvar visitantes**.
4. Peça uma nova mensagem. Ela deve aparecer como **Recebido sem envio**. Mensagens recebidas nessa etapa nunca entram na fila, mesmo quando você habilita as respostas depois.
5. Confira que as outras integrações não responderão ao mesmo pedido. Cadastre uma regra exclusiva com a opção **Somente o termo**. Para testar uma resposta real, marque **Permitir DMs reais para os IDs da lista** e salve. Peça outra DM com o termo. Confira a conversa e o evento `matched_sent`.

## O que fica limitado

* A conta valida sua identidade, sem renovação automática de token nem importação automática de publicações. O administrador pode usar um novo token da mesma conta. Nunca compartilhe a autorização de outra instalação.
* O filtro descarta eventos de terceiros antes de gravar ou enfileirar. O servidor ainda recebe o corpo da requisição. Desative o registro de conteúdo e credenciais no proxy. Um convite válido registra os identificadores e o horário, sem o texto do código. Mensagens dos autorizados seguem os [prazos de retenção de eventos](operacao.md#escolha-o-que-expira). A lista fica salva até que o administrador a altere.
* Mantenha os relógios do banco e do servidor sincronizados. O filtro exige horário assinado posterior à última gravação da lista, em segundos ou milissegundos. Para mensagens, usa `messaging.timestamp`. Para comentários, usa `entry.time`, que indica o [envio da notificação](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup), sem comprovar a data de criação do comentário. Notificações sem horário, com horário futuro ou no mesmo instante da autorização são descartadas. Faça um novo pedido após salvar.
* Respostas públicas, moderação e chamadas à IA ficam desativadas. Casos que precisariam de classificação aguardam revisão. As demais regras, a prevenção de repetição e os intervalos continuam valendo.
* Para incluir comentários, confirme separadamente as permissões, o isolamento da publicação e o ID do autor em `value.from.id`. Habilite o campo **comments** no app e execute `bash manage.sh test subscribe --comments` para inscrever ambos os campos. Se quiser vincular uma regra a uma publicação, `bash manage.sh test media` importa as publicações da conta. A resposta permitida continua sendo privada.

## Interromper e retomar

Desmarque a permissão e salve. Para bloquear também a entrada de mensagens, esvazie a lista e salve. Cada gravação encerra os pedidos pendentes e retidos da lista anterior. Um envio já iniciado pode terminar antes de a alteração ser confirmada. Remover um ID preserva o histórico. Uma tela antiga precisa ser atualizada antes de salvar.

Use `docker compose --env-file .env.test -p manochat-test stop` para parar. Ao repetir `bash install.sh test`, a instalação preserva a lista e a permissão salvas. Ao desconectar localmente pelo painel, os envios são desligados. Confira o estado da inscrição do app de teste na Meta ao encerrar. Não revogue permissões compartilhadas com outros serviços.
