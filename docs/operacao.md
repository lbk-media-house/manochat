# Operação e privacidade

## O que guardar

Proteja os arquivos `.env.demo`, `.env.test`, `.env.live` e, se existir, `.env.live.ia` com acesso exclusivo à conta do serviço. Eles ficam fora do Git e da imagem. Restrinja também o acesso ao Docker e aos backups. Evite exportar variáveis com os mesmos nomes no shell ao executar o Compose.

| Variável | Função |
| --- | --- |
| `COMPOSE_PROJECT_NAME`, `MANOCHAT_MODE` | Isolam os serviços e volumes de cada ambiente |
| `PORT`, `NEXTAUTH_URL` | Porta local e origem canônica do painel |
| `DB_PASSWORD` | Acesso ao PostgreSQL interno. O Compose monta a variável `DATABASE_URL` dos serviços. |
| `MASTER_KEY` | Chave de 32 bytes em hexadecimal para AES-256-GCM. Preserve a original junto do plano de recuperação. |
| `NEXTAUTH_SECRET` | Protege as sessões. A troca invalida as sessões existentes. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Cadastro do primeiro administrador. Alterar esses campos não redefine um usuário existente. Convide as outras pessoas pela [equipe](uso.md#trabalhar-em-equipe). |
| `MANOCHAT_IG_LOGIN` | `unified` para login unificado ou `instagram` para login direto. A ausência da variável preserva o login direto. Valor vazio ou diferente do cadastro impede a conexão. |
| `META_APP_ID`, `META_APP_SECRET` | Identificam o app e validam a assinatura do webhook |
| `META_LOGIN_CONFIG_ID`, `INSTAGRAM_APP_ID` | Opcionais. Ativam o [login pelo painel](meta.md#9-ative-o-login-pelo-painel) no login unificado e no direto, nessa ordem. Não são segredos. |
| `IG_WEBHOOK_VERIFY_TOKEN` | Verificador escolhido pelo operador. Se mudar, repita a validação no painel da Meta. |
| `IG_ACCESS_TOKEN` | Autorização inicial da homologação. No ambiente `live` é opcional, e a primeira conta entra pelo painel. Depois do cadastro, use **Configurações** para substituir o token. |
| `MANOCHAT_TOKEN_REFRESH` | Em `live` com login direto, use `auto` para renovação pelo worker ou `manual` para troca manual. Login unificado e homologação usam troca manual. Sem valor, a renovação é manual. Veja o [guia do Instagram](meta.md#7-mantenha-o-acesso). |
| `MANOCHAT_RECOVER_COMMENTS` | `on` para procurar [comentários que a Meta não avisou](uso.md#comentários-que-a-meta-não-avisou) ou `off`. Vale em `live`. Sem valor, a busca fica desligada. |
| `MANOCHAT_API_TOKEN`, `LLM_*` | [Integrações opcionais](integracoes.md) |

## Dados e retenção

O PostgreSQL armazena o cadastro, o hash da senha, o token do Instagram e o segredo TOTP cifrados, os códigos de recuperação protegidos e o verificador do webhook. O verificador é consultado como texto. Os textos de mensagens, nomes de usuário, IDs, regras, legendas e decisões de moderação também ficam legíveis no banco. Use armazenamento e cópias cifrados.

Em [homologação](testes.md), use `.env.test`, porta 3002 e `bash install.sh test` nos procedimentos de manutenção. A lista de visitantes e a permissão de DM também fazem parte do backup. Uma restauração pode repor autorizações antigas. Isole a saída e confira os acessos antes de reativar a integração.

### Escolha o que expira

Por padrão, o worker preserva o histórico. Isso também vale para quem atualiza uma instalação antiga sem definir os prazos. Antes, o worker apagava eventos, decisões de moderação e registros de envio após 30 dias e tentativas de acesso após sete. Revise a política de privacidade da sua instalação e acompanhe o espaço no banco.

Cada prazo é independente. No arquivo do ambiente, deixe a variável vazia ou ausente para preservar aquela categoria. Para autorizar a exclusão automática, informe um número inteiro de dias entre 1 e 36500, sem sinal, fração ou zeros à esquerda.

| Variável | O que pode ser apagado |
| --- | --- |
| `MANOCHAT_RETENTION_EVENTS_DAYS` | Eventos encerrados e convites sem toque, contando da data mais recente entre recebimento e processamento. Pedidos pendentes, retidos para revisão ou em estado desconhecido ficam protegidos. O botão de um convite apagado deixa de funcionar. Os links enviados continuam abrindo e a contagem de cliques permanece. |
| `MANOCHAT_RETENTION_MODERATION_DAYS` | Decisões de moderação, contando da última ação de criação, ocultação ou reversão. Você perde o registro para desfazer a ação pelo painel. |
| `MANOCHAT_RETENTION_DEDUP_DAYS` | Registros de envio, contando da data do envio. A mesma pessoa poderá receber outra vez o material. |
| `MANOCHAT_RETENTION_AUTH_DAYS` | Tentativas de acesso, contando da data de cada tentativa. |

Por exemplo, para remover apenas as tentativas de acesso com mais de sete dias, defina `MANOCHAT_RETENTION_AUTH_DAYS=7` e deixe os outros três campos vazios. O cadastro provisório de segundo fator vencido é descartado mesmo sem prazos. O segundo fator já ativado permanece intacto.

Faça um backup antes de definir ou reduzir um prazo. Confira se o prazo cobre a janela de conversa e o intervalo entre envios configurados no painel. A remoção de eventos também descarta seus identificadores de webhook. Uma nova entrega do mesmo evento pode voltar a ser processada.

Aplique as mudanças com `bash install.sh` na demonstração ou `bash install.sh live` na instalação conectada. A preparação e o worker validam os prazos antes de processar tarefas. Um valor inválido impede a partida. Veja o nome da variável nos logs de `setup` ou `worker`. O worker aplica os prazos **já na inicialização** e a cada 24 horas, inclusive sobre dados restaurados. Para interromper a limpeza, esvazie os campos e repita o instalador. Isso não recupera registros que já foram apagados.

Os totais diários de seguidores e os números das publicações ficam no banco sem prazo de exclusão. São dados da conta, sem identificar seguidores.

A lista de publicações é um cache local de até 60 páginas de 50 itens por sincronização. Uma publicação removida na origem pode permanecer no cache.

Defina uma política de retenção para mídia, fila, logs e backups. Para atender a pedidos de exclusão, localize os registros associados à conta, ao remetente e à publicação, confira também ações de moderação, provedores opcionais e cópias. Se o comentário ainda estiver no Instagram, apague-o ou oculte-o lá primeiro. Caso contrário, a busca de comentários pode registrá-lo de novo. O produto não automatiza todo esse processo. Mantenha informações de contato, privacidade e exclusão de dados disponíveis aos usuários.

## Supervisão

```bash
docker compose --env-file .env.live ps
curl -fsS http://127.0.0.1:3001/api/live
curl -fsS http://127.0.0.1:3001/api/health
docker compose --env-file .env.live logs --tail 40 worker
```

O primeiro endpoint verifica a aplicação web. O segundo retorna 503 se o banco ou o worker falhar, se a fila atrasar mais de 15 minutos ou se ocorrerem pelo menos três falhas recentes de envio em uma hora. No modo conectado, também requer ao menos uma conta ativa. Todas as contas ativas precisam ter a identidade confirmada nos últimos 90 minutos e validade não vencida quando conhecida. O endpoint não informa a causa. No painel, o **Diagnóstico**, aberto pela **Visão geral**, mostra qual item falhou e qual conta precisa de atenção. O worker valida a cada hora. Confirme a entrega real de eventos após mudanças na Meta, pois a saúde não verifica a assinatura da conta no webhook.

A renovação e o login pelo painel usam chamadas HTTPS de servidor para servidor. A Meta exige a credencial ou o segredo do app no endereço de algumas delas. A volta do login traz um código de uso único em `/api/instagram/callback`. Desative o registro de endereços completos, parâmetros e cabeçalhos também nas requisições de saída, inclusive no monitoramento. O worker registra uma falha sem mostrar a credencial. A substituição fica cifrada no banco. Uma cópia anterior pode conter um token que já não funciona.

Use uma origem HTTPS dedicada, controle acesso ao painel, monitore falhas e aplique limites de tráfego no proxy. Evite registrar URLs com parâmetros de busca. Mantenha `/r/` acessível sem login no proxy, porque é ali que os botões das mensagens abrem, e deixe esses endereços fora do registro de acesso: cada um corresponde a uma mensagem. O painel usa sessões com validade de 30 dias e permite ativar autenticação por aplicativo. Guarde os códigos de recuperação antes de fechar a tela. A instalação não envia e-mails de redefinição.

## Atualizar o filtro de intenção

A migração `0008_intent_modes` acrescenta campos opcionais na conta e na regra e uma lista vazia de expressões. Preserve os arquivos e o banco antes de atualizar. Se o filtro anterior estava ativo, o novo padrão é **Somente o termo**. A antiga autorização automática de comentários de até dez palavras ou mensagens com alta cobertura do termo deixa de valer. Para voltar a consultar o classificador em mensagens com contexto, escolha **Termo e pedidos por IA**. Uma conta que tinha desativado o filtro continua com **Qualquer ocorrência**.

Confira o modo das regras antes de reativar o worker. As regras sem escolha própria herdam a conta. O histórico retido continua disponível para revisão, sem reprocessamento automático. Um worker antigo ignora os novos campos. Ao voltar de versão, restaure a cópia anterior do banco e confirme o comportamento dos envios no ambiente isolado.

## Atualizar para várias contas

A migração `0012_multiple_accounts` inclui a conta na chave das publicações e da moderação. A conta, as regras e o histórico existentes são preservados. Faça a cópia do banco antes de atualizar. A versão anterior não reconhece as chaves novas. Para voltar, restaure juntos o commit e o banco.

Se uma integração usa `POST /api/keywords`, acrescente o campo [`account`](integracoes.md#cadastrar-palavras-por-http) antes de conectar a segunda conta. Sem ele, a API recusa novos pedidos com `account_required`.

## Atualizar para as métricas

A migração `0013_instagram_metrics` acrescenta campos opcionais nas publicações e na conta e cria a tabela `account_days`. Os dados existentes são preservados. Para ver visualizações, alcance, salvos e compartilhamentos, inclua a [permissão de métricas](meta.md#2-crie-o-app) no app e troque o token de cada conta. O worker passa a fazer uma ou duas consultas por publicação lida, além das consultas da conta.

## Atualizar para as etapas da mensagem

A migração `0016_rule_steps` acrescenta campos opcionais nas regras e nos eventos. As etapas começam desligadas, e as regras existentes respondem como antes. Para receber os toques nos botões, uma conta já conectada precisa de duas ações. No app da Meta, ative o campo **messaging_postbacks** como descreve o [guia da Meta](meta.md#5-habilite-os-eventos-nas-duas-pontas). Depois, use **Refazer inscrição de eventos** em **Configurações** para cada conta, ou `bash manage.sh subscribe` para todas. Uma versão anterior não reconhece quem aguarda um toque. Para voltar, restaure juntos o commit e o banco.

## Atualizar para a equipe

A migração `0018_team` acrescenta o papel de cada pessoa, a tabela de convites e quem criou cada chave de leitura. Quem já tinha acesso continua com ele, como administração. As sessões abertas permanecem válidas. Com uma pessoa só no painel, as chaves de leitura que já existiam ficam no nome dela. Com mais de uma, elas aparecem como **Sem autoria registrada** e continuam valendo quando alguém sai, então confira a lista e revogue as que não reconhecer. A versão anterior não grava o papel de um cadastro novo. Para voltar, restaure juntos o commit e o banco.

## Backup, atualização e recuperação

Guarde em local privado o commit instalado, os arquivos de configuração, incluindo `.env.live.ia` se existir, e uma cópia do banco. Execute na pasta do repositório com um diretório de backup externo protegido. O exemplo cria um arquivo novo na pasta acima do projeto. Transfira para armazenamento cifrado e teste a restauração.

```bash
umask 077
git rev-parse HEAD
backup=$(mktemp ../manochat-backup.XXXXXXXX)
docker compose --env-file .env.live exec -T db pg_dump -U manochat -Fc manochat > "$backup"
docker compose --env-file .env.live exec -T db pg_restore --list < "$backup" >/dev/null
```

Verifique se todos os comandos passaram. Para atualizar, leia as mudanças, selecione uma versão revisada e execute `bash install.sh live`. Repita as verificações de saúde. Para demo, troque o arquivo por `.env.demo` e use `bash install.sh`.

Para recuperar, use um servidor isolado com saída de rede bloqueada para a Meta e para o provedor de IA. Baixe o mesmo commit e as imagens antes do isolamento. Restaure o arquivo de configuração original com permissão 600. Confirme que o volume de destino está vazio e que a variável `backup` aponta para a cópia correta. Suba apenas o banco e espere que esteja saudável.

```bash
docker compose --env-file .env.live up -d --wait db
docker compose --env-file .env.live exec -T db pg_restore -U manochat --exit-on-error --single-transaction --no-owner -d manochat < "$backup"
```

**Antes de iniciar o worker restaurado**, defina `MANOCHAT_TOKEN_REFRESH=manual` e `MANOCHAT_RECOVER_COMMENTS=off` no arquivo restaurado até encerrar o ensaio. Deixe os quatro prazos vazios na cópia da configuração para preservar o histórico durante a conferência. Versões antigas com limpeza fixa ignoram esses campos. Verifique as tabelas, as regras, a fila e os eventos pendentes antes de reativar a saída. Uma cópia antiga pode conter envios ainda pendentes e [chaves de leitura](integracoes.md#ler-regras-e-métricas) que você já tinha revogado. Confira a lista de chaves em **Configurações**. Pare a instalação anterior antes de reativar a substituta. A cópia também não conhece as respostas enviadas depois dela. Espere 24 horas desde a reativação antes de voltar a ligar a busca de comentários, para que ninguém receba a mesma mensagem outra vez. Ao retomar o serviço, execute `bash install.sh live`, confira o acesso e faça um teste controlado. Para reverter uma atualização incompatível, recupere juntos o commit e o banco anteriores.
