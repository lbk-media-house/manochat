# Criar o aplicativo e conectar o Instagram

O ManoChat aceita o **login unificado** e o **login direto do Instagram**. Este guia atende quem administra uma ou mais contas profissionais e quer hospedar a aplicação. Você instala, confirma o webhook e conecta a conta no painel, pelo [login do Instagram](#9-ative-o-login-pelo-painel) ou com um token gerado na Meta. Não há cadastro público de clientes.

Para testar só com visitantes autorizados, siga o [guia de homologação](testes.md). Os comandos de instalação e inscrição abaixo são para o ambiente normal.

## 1. Prepare a conta e o domínio

* Use uma conta profissional pública do Instagram, de criador de conteúdo ou empresa, que você administra. Comece com uma conta de teste.
* Cadastre-se no [Meta for Developers](https://developers.facebook.com/). Entre com um usuário que possa administrar o app.
* Separe um servidor com os [pré-requisitos de instalação](instalacao.md) e um domínio apontando para ele. Nos exemplos, substitua `chat.example.org` pelo seu domínio. A Meta precisa alcançar o webhook por HTTPS com um certificado válido.

## 2. Crie o app

1. Em [Meus aplicativos](https://developers.facebook.com/apps/), escolha **Criar aplicativo**. Informe o nome e um e-mail de contato que você acompanha. Selecione o portfólio empresarial que administra a conta, conforme solicitado.
2. Escolha **Gerenciar mensagens e conteúdo no Instagram**. Se o assistente mostrar apenas destaques, filtre por **Tudo**. Depois de criar o app, abra **Casos de uso > Personalizar > API do Instagram**.
3. Confira o tipo de login disponível. Use a mesma coluna da tabela na configuração do app e na instalação do ManoChat.

| Acesso | Login unificado (`unified`) | Login direto (`instagram`) |
| --- | --- | --- |
| Identificação e publicações | `instagram_basic` | `instagram_business_basic` |
| Mensagens privadas | `instagram_manage_messages` | `instagram_business_manage_messages` |
| Comentários | `instagram_manage_comments` | `instagram_business_manage_comments` |
| Métricas, opcional | `instagram_manage_insights` | `instagram_business_manage_insights` |

Sem a permissão de métricas, o painel ainda mostra seguidores, curtidas e comentários. As respostas funcionam do mesmo jeito.
**Login unificado.** Na etapa **Configure seu app**, crie uma configuração a partir do modelo ou selecione uma compatível com o Login do Instagram. Abra **Prévia > Editar permissões**. Mantenha as duas primeiras permissões para testar DMs. Inclua comentários para o fluxo completo. Remova as permissões de anúncios e publicação de conteúdo. Deixe a conta de anúncios fora da autorização. Em **URL de redirecionamento**, use `https://chat.example.org/api/instagram/callback` com seu domínio, se for ativar o [login pelo painel](#9-ative-o-login-pelo-painel). Reserve a URL do webhook para a etapa 5. Veja o [guia da Meta para login unificado](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started).

**Login direto.** Se o app já usa **Configuração da API com login do Instagram**, mantenha esse fluxo e suas permissões. Veja o [guia do login direto](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started). Se o painel indicar que a opção está indisponível para o novo app, escolha `unified`.

## 3. Autorize a conta e separe as credenciais

Para testar em desenvolvimento, convide a conta profissional como **Testador do Instagram** em **Funções** ou **Adicionar conta**. Entre com essa conta no Instagram pelo navegador. Aceite o convite do app correto em **Configurações > Permissões do site > Apps e sites > Convites de testador**. Com o [login pelo painel](#9-ative-o-login-pelo-painel), basta isso. Sem ele, abra **Gerar tokens de acesso**, clique em **Gerar token** ao lado da conta, confirme o login e guarde a credencial quando aparecer.

Autorize só as contas que o ManoChat deve atender. O token do login unificado pode liberar várias, e você escolhe no painel quais conectar. A homologação aceita uma única conta e recusa um token que alcance outras. No login direto, cada token libera uma conta. Ao trocar o token, confirme que ele foi emitido pelo mesmo app e inclui a mesma conta.

| O instalador solicita | Onde obter |
| --- | --- |
| ID do aplicativo | Use o **App ID** numérico em **Configurações do app > Básico**. O ID da configuração de login identifica apenas o modelo de acesso. |
| Segredo do app | Para `unified`, use o **App Secret** da Meta em **Configurações do app > Básico**. Para `instagram`, use o **Instagram App Secret** da integração. |
| ID do login, opcional | O ID da [etapa 9](#9-ative-o-login-pelo-painel), para conectar contas sem copiar tokens. Deixe em branco para usar um token no painel. |
| Verificador do webhook | Crie uma sequência aleatória exclusiva com pelo menos 32 caracteres. Repita o valor na etapa 5. |

O token da conta não passa pelo instalador `live`. Só a [homologação](testes.md) pede o token na instalação. Para `unified`, use o token de acesso do usuário do sistema. Para `instagram`, use o token de usuário do Instagram.

Guarde as credenciais separadamente em um gerenciador de segredos. Evite expor os valores em capturas de tela, issues, logs e endereços do navegador.

## 4. Inicie o ManoChat e configure HTTPS

No servidor, entre na pasta do projeto e execute o instalador. Informe o e-mail e uma nova senha do administrador local. Use a origem pública completa, por exemplo `https://chat.example.org`, sem barra final. Informe o tipo de login e os campos da tabela. A escolha vale para todas as contas. Para mudar de fluxo, crie uma instalação separada.

```bash
bash install.sh live
```

O instalador inicia uma base separada da demonstração, ainda sem conta. A porta 3001 escuta apenas no próprio servidor. Aponte seu proxy HTTPS para ela. Exemplo de **Caddyfile** com o [Caddy instalado no mesmo servidor](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy).

```caddyfile
chat.example.org {
    reverse_proxy 127.0.0.1:3001 {
        header_up -CF-Connecting-IP
    }
}
```

Se o proxy já estiver em uso, acrescente somente o bloco do domínio escolhido. Valide a configuração e recarregue o proxy. Garanta que as portas públicas do HTTPS e da validação do certificado estejam acessíveis. Preserve o Host, o protocolo, o corpo original e o cabeçalho de assinatura. Descarte cabeçalhos de IP fornecidos pelo cliente e use os do proxy confiável. Desative registros de query string, cookies, corpo e autorização no proxy e no monitoramento.

Abra `https://chat.example.org/api/health` e confira `ok` igual a `true`. Entre no painel e ative o segundo fator em **Configurações**. A conta entra na etapa 5, depois do webhook.

## 5. Confirme o webhook e conecte a conta

1. No app da Meta, abra **Configurar webhooks** na API do Instagram. No login unificado, é a etapa 3.
2. Em **Callback URL**, use `https://chat.example.org/api/webhook/meta` com seu domínio. Em **Verify token**, informe o verificador escolhido na etapa 3. Salve. A Meta faz um GET e recebe o desafio de volta.
3. Em **Gerenciar**, confira o objeto Instagram e os campos **comments**, **messages** e **messaging_postbacks**. O último avisa os toques nos botões das [etapas da mensagem](uso.md#antes-e-depois-da-mensagem). Desative os campos que não pretende usar. Se desativar **comments**, mantenha também `MANOCHAT_RECOVER_COMMENTS=off` no arquivo do ambiente, porque a busca de comentários não depende desse campo. A aplicação trata respostas e menções em stories quando chegam em mensagens.
4. No painel, abra **Configurações > Conectar conta**. Use **Entrar com o Instagram** ou cole o token e escolha a conta. O ManoChat confere a identidade, cifra o token, inscreve a conta nos três campos indicados e lê as publicações. Use um app dedicado para preservar inscrições de outras integrações.
5. Confirme o nome de usuário em **Configurações**. Se a conta estiver errada, use **Desconectar localmente** antes de criar regras. Para acrescentar contas, conclua a etapa 6 e siga a [etapa 8](#8-inclua-outras-contas).

Se a Meta não confirmar a inscrição, corrija as permissões e use **Refazer inscrição de eventos** na página da conta. Para refazer a de todas as contas ativas, inclusive quando surgir um novo campo, execute no servidor o comando abaixo.

```bash
bash manage.sh subscribe
```

O comando consulta a identidade e envia um POST para `/{id-da-conta}/subscribed_apps` na Graph API do Instagram v27.0. A confirmação aparece no terminal sem mostrar o token. O servidor verifica os eventos recebidos com HMAC-SHA256 e o App Secret. Consulte a [configuração oficial de webhooks](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup).

## 6. Confira com um teste controlado

* Faça um comentário de teste antes de ativar regras. Ele deve aparecer em **Eventos**, sem disparar resposta. O teste do painel da Meta pode usar um ID fictício, que o ManoChat ignora.
* Em **Palavras-chave**, crie uma regra com um termo exclusivo e restrinja a uma publicação de teste. Deixe o campo de comentário público vazio. Aguarde a atualização das regras e peça a outro testador autorizado que comente o termo.
* Confira **Eventos** e a caixa de entrada da conta de teste, inclusive solicitações de mensagem. Toda conta conectada é ignorada para evitar ciclos. Depois desative a regra de teste.

| Sintoma | Confira |
| --- | --- |
| A validação do webhook falhou | HTTPS válido, rota sem redirecionamento ou tela de login, verificador idêntico e serviço no modo conectado |
| O GET passou, mas o POST retorna 403 | App Secret do app responsável pelo webhook, cabeçalho de assinatura e corpo sem alterações |
| A conta está saudável e não há eventos | Funções dos testadores, acesso às mensagens no Instagram, permissões, campos do webhook e inscrição da conta na etapa 5 |
| A publicação não aparece | Execute `bash manage.sh media` e confira se a publicação pertence à conta escolhida na regra |
| **Métricas** avisa que o token não tem acesso | Inclua a permissão de métricas da etapa 2, gere outro token e use **Validar e conectar**. A leitura recomeça após a troca. |
| Envio sem confirmação | Se a resposta da Meta vier sem ID de mensagem válido, o painel registra uma falha. Confira a conversa antes de reenviar. |
| Evento recebido sem envio | Motivo na linha do evento, palavra ativa, escopo da publicação, conversa em andamento, repetição e limites da Meta |

## 7. Mantenha o acesso

**Login unificado.** Confira a expiração na configuração da Meta. Mesmo um token sem vencimento pode perder acesso. O ManoChat usa troca manual e ignora `MANOCHAT_TOKEN_REFRESH=auto` nesse fluxo. Com o [login pelo painel](#9-ative-o-login-pelo-painel), use **Reconectar com o Instagram**. Para substituir a credencial manualmente, use **Configurações > Validar e conectar** com um token do mesmo app que inclua a mesma conta. As outras contas ativas que usavam o token anterior e aparecem no novo são atualizadas juntas. Confira as demais antes de revogar o token antigo na Meta.

**Login direto.** O [token gerado no painel](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started) tem validade de até 60 dias. A Meta permite [renovar um token de longa duração](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login) com pelo menos 24 horas de emissão, ainda válido e com a permissão `instagram_business_basic`.

Em uma nova instalação `live` com login direto, o instalador grava `MANOCHAT_TOKEN_REFRESH=auto` em `.env.live`. Em uma **instalação existente**, o campo ausente ou vazio mantém a renovação manual. Para mudar, defina `auto` ou `manual` e repita `bash install.sh live`. Se outro serviço já administra o token, mantenha `manual`. A demonstração e a homologação nunca renovam tokens.

Com a renovação automática do login direto, o worker verifica a necessidade de renovação ao iniciar e a cada seis horas. Quando a validade ainda é desconhecida, ele aguarda pelo menos 24 horas após o cadastro ou a troca manual. Use um token recém-gerado para evitar que ele vença durante essa espera. Após a primeira renovação, **Configurações** mostra a validade informada pela Meta. A próxima tentativa ocorre quando faltarem dez dias ou menos.

O worker confirma a identidade antes da renovação e com o novo token. Uma falha mantém a credencial armazenada e permite outra tentativa no próximo ciclo. Uma troca manual ou desconexão feita nesse intervalo tem prioridade. Se o acesso vencer, for revogado ou continuar sem confirmação, abra **Configurações** e use **Reconectar com o Instagram**, se o [login pelo painel](#9-ative-o-login-pelo-painel) estiver ativo, ou gere outro token da mesma conta e use **Validar e conectar**. Confira a saúde e os eventos. Repetir o instalador não troca o token de uma conta existente.

Para interromper o acesso, use **Desconectar localmente**, remova também a integração e as inscrições na Meta e revogue o token. Confira as cópias de segurança.

## 8. Inclua outras contas

O ambiente `live` atende várias contas com o mesmo app e o mesmo tipo de login.

1. Repita a etapa 3 para a nova conta. No login unificado, atribua a conta ao usuário do sistema e gere um token que inclua todas as contas desejadas. No login direto, gere um token para cada conta.
2. Abra **Configurações > Conectar contas**. Com o [login pelo painel](#9-ative-o-login-pelo-painel) ativo, use **Entrar com o Instagram** e siga para o passo 4. Sem ele, cole o token e clique em **Conferir contas**. Nada é salvo nessa consulta.
3. Marque as contas e clique em **Conectar**. O ManoChat cifra o token, inscreve cada conta nos campos **comments**, **messages** e **messaging_postbacks** e lê as publicações. Se a Meta não confirmar a inscrição, a conta continua cadastrada. Corrija as permissões, abra a conta em **Configurações** e use **Refazer inscrição de eventos**.
4. Crie as regras da nova conta. Ela começa sem palavras-chave e com as configurações iniciais. Repita o teste da etapa 6.

Uma conta já cadastrada aparece na lista sem poder ser marcada. Para reconectá-la ou trocar o token, abra a conta em **Configurações**. Veja como [trabalhar com várias contas](uso.md#com-várias-contas).

## 9. Ative o login pelo painel

Com o login ativo, **Conectar contas** mostra **Entrar com o Instagram**. A pessoa que administra autoriza a conta na Meta e volta ao painel, sem copiar tokens. Isso vale também para a primeira conta. O recurso existe apenas no ambiente `live`.

1. No app da Meta, cadastre a URL de retorno `https://chat.example.org/api/instagram/callback` com seu domínio. Ela precisa ser idêntica, sem barra no final. No login unificado, fica em **Configure seu app > URL de redirecionamento**. No login direto, em **Configuração da API com login do Instagram > Configurar login da empresa > Configurações > URIs de redirecionamento do OAuth**.
2. Informe ao instalador o ID do seu tipo de login. Em uma instalação existente, acrescente a variável ao `.env.live`. Nenhum dos dois é segredo.

| Login | Variável | Onde obter |
| --- | --- | --- |
| Unificado | `META_LOGIN_CONFIG_ID` | O `config_id` da **URL de login**, na configuração da etapa 2 |
| Direto | `INSTAGRAM_APP_ID` | **ID do app do Instagram**, ao lado do Instagram App Secret. É diferente do App ID da Meta. |

3. Se mudou o arquivo, execute `bash install.sh live` de novo. Abra **Configurações > Conectar contas**.

No login direto, o painel pede as quatro permissões da etapa 2, inclusive a de métricas. Inclua todas no app. O token recebido vale 60 dias, e o painel já mostra a validade. No login unificado, as permissões vêm da configuração.

Em **Conectar contas**, as contas autorizadas que ainda não estão no painel são incluídas sem regras e as ativas recebem o novo token. No login unificado, a configuração precisa incluir as permissões usadas por todas elas. Em **Reconectar com o Instagram**, mudam a conta aberta e as que dividiam o token anterior com ela. Uma conta desconectada continua desconectada, mesmo que apareça na autorização. Para religá-la, abra a conta em **Configurações** e use **Reconectar com o Instagram**.

| Aviso no painel | Confira |
| --- | --- |
| **Este login não vale mais** | O pedido dura dez minutos, vale uma vez e precisa terminar no mesmo navegador e na mesma sessão |
| **A Meta não confirmou o login** | URL de retorno idêntica, ID da tabela acima e segredo do mesmo app |
| **Faltou autorizar mensagens ou comentários** | As permissões do app e as opções marcadas na tela da Meta |
| **O login foi feito com outra conta** | Saia do Instagram no navegador e entre com a conta mostrada |

## Antes de operar com público real

Teste com os papéis permitidos pelo app. A Meta diferencia acesso padrão para contas que você administra e acesso avançado para contas de terceiros. Confira no painel os requisitos de verificação da empresa, política de privacidade, exclusão de dados, revisão das permissões, gravações de demonstração e publicação. Conclua todas as etapas exigidas para o caso de uso. A instalação local não concede aprovações. Consulte [acessos para mensagens](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api) e [revisão do app](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app).
