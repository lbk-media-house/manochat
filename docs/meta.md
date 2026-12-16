# Criar o aplicativo e conectar o Instagram

O ManoChat usa **Instagram API with Instagram Login**. Este guia atende quem administra uma conta profissional própria e quer hospedar a aplicação. O acesso à conta é manual. Não há cadastro público de clientes nem fluxo OAuth para terceiros.

Para testar só com visitantes autorizados, siga o [guia de homologação](testes.md). Os comandos de instalação e inscrição abaixo são para o ambiente normal.

## 1. Prepare a conta e o domínio

* Use uma conta profissional pública do Instagram, de criador de conteúdo ou empresa, que você administra. Comece com uma conta de teste.
* Cadastre-se no [Meta for Developers](https://developers.facebook.com/). Entre com um usuário que possa administrar o app.
* Separe um servidor com os [pré-requisitos de instalação](instalacao.md) e um domínio apontando para ele. Nos exemplos, substitua `chat.example.org` pelo seu domínio. A Meta precisa alcançar o webhook por HTTPS com um certificado válido.

## 2. Crie o app

1. Em [Meus aplicativos](https://developers.facebook.com/apps/), escolha **Criar aplicativo**. Informe o nome e um e-mail de contato que você acompanha. Selecione o portfólio empresarial que administra a conta, conforme solicitado.
2. Quando o assistente mostrar o caso de uso, escolha **Outro** (*Other*) e o tipo **Empresa** (*Business*). Conclua a criação e adicione o produto **Instagram** em **Configurar**.
3. Na seção **Instagram**, abra **Configuração da API com login do Instagram**. O painel pode exibir *API setup with Instagram business login*. Os fluxos de login unificado ou via Facebook usam credenciais e endereços diferentes.
4. Confira os acessos que o app vai usar. A configuração exata depende das funções liberadas pela Meta.

| Permissão | Uso |
| --- | --- |
| `instagram_business_basic` | Identificar a conta e listar as publicações |
| `instagram_business_manage_comments` | Receber e gerenciar comentários |
| `instagram_business_manage_messages` | Receber mensagens e enviar respostas privadas |

Siga o [assistente oficial da Meta](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app) se os nomes das etapas aparecerem diferentes.

## 3. Autorize a conta e separe as credenciais

Em **Instagram**, escolha **Adicionar conta**, faça login no Instagram e autorize o acesso. Se houver convite de testador pendente, aceite pelo Instagram na área de **Apps e sites**, em convites de testador. Volte ao app, confira a conta em **Funções do app** e clique em **Gerar token** ao lado da conta desejada. Confirme o login. Guarde os valores em um gerenciador de senhas.

| O instalador solicita | Onde obter |
| --- | --- |
| ID do aplicativo | Em **Configurações do app > Básico**, copie o App ID numérico da aplicação Meta. O ManoChat descobre o ID da conta pelo token. |
| Segredo do app | Na configuração da API com login do Instagram, localize o **Instagram App Secret** da integração que assina os eventos. Confira a assinatura com um evento de teste. O token de acesso e o verificador do webhook têm outras funções. |
| Token da conta | A credencial de usuário do Instagram que você acabou de gerar. Ela autoriza as chamadas da API. |
| Verificador do webhook | Crie uma sequência aleatória exclusiva com pelo menos 32 caracteres no seu gerenciador. Você vai repetir exatamente esse valor na etapa 5. |

Mantenha esses valores separados. Não envie credenciais em issues, não use o verificador como segredo do app e não cole tokens em endereços do navegador. Veja [obtenção do token e identificação da conta](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started).

## 4. Inicie o ManoChat e configure HTTPS

No servidor, entre na pasta do projeto e execute o instalador. Informe o e-mail e uma nova senha do administrador local. Use a origem pública completa, por exemplo `https://chat.example.org`, sem barra final. Responda aos quatro campos da tabela.

```bash
bash install.sh live
```

O instalador consulta a Meta, valida a identidade, cifra o token e inicia uma base separada da demonstração. A porta 3001 escuta apenas no próprio servidor. Aponte seu proxy HTTPS para ela. Exemplo de **Caddyfile** com o [Caddy instalado no mesmo servidor](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy).

```caddyfile
chat.example.org {
    reverse_proxy 127.0.0.1:3001 {
        header_up -CF-Connecting-IP
    }
}
```

Se o proxy já estiver em uso, acrescente somente o bloco do domínio escolhido. Valide a configuração e recarregue o proxy. Garanta que as portas públicas do HTTPS e da validação do certificado estejam acessíveis. Preserve o Host, o protocolo, o corpo original e o cabeçalho de assinatura. Descarte cabeçalhos de IP fornecidos pelo cliente e use os do proxy confiável. Desative registros de query string, cookies, corpo e autorização no proxy e no monitoramento.

Abra `https://chat.example.org/api/health` e confira `ok` igual a `true`. Entre no painel, confirme o nome de usuário em **Configurações** e ative o segundo fator. Se a conta estiver errada, pare antes de configurar envios. Use uma instalação e um volume novos para outra conta.

## 5. Habilite os eventos nas duas pontas

1. No app da Meta, abra **Instagram > Configurar webhooks** e escolha **Configurar**.
2. Em **Callback URL**, use `https://chat.example.org/api/webhook/meta` com seu domínio. Em **Verify token**, informe o verificador escolhido na etapa 3. Salve. A Meta faz um GET e recebe o desafio de volta.
3. Em **Gerenciar**, confira o objeto Instagram e os campos **comments** e **messages**. Desative os campos que não pretende usar. A aplicação trata respostas e menções em stories quando chegam em mensagens.
4. Com a conta correta confirmada, execute no servidor o comando abaixo. Ele altera a inscrição do app nessa conta para os dois campos indicados. Use um app dedicado para preservar inscrições de outras integrações.

```bash
bash manage.sh subscribe
```

O comando consulta a identidade e envia um POST para `/{id-da-conta}/subscribed_apps` na Graph API do Instagram v27.0. A confirmação aparece no terminal sem mostrar o token. O servidor verifica os eventos recebidos com HMAC-SHA256 e o App Secret. Consulte a [configuração oficial de webhooks](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup).

## 6. Confira com um teste controlado

* Faça um comentário de teste antes de ativar regras. Ele deve aparecer em **Eventos**, sem disparar resposta. O teste do painel da Meta pode usar um ID fictício, que o ManoChat ignora.
* Em **Palavras-chave**, crie uma regra com um termo exclusivo e restrinja a uma publicação de teste. Deixe o campo de comentário público vazio. Aguarde a atualização das regras e peça a outro testador autorizado que comente o termo.
* Confira **Eventos** e a caixa de entrada da conta de teste, inclusive solicitações de mensagem. A própria conta conectada é ignorada para evitar ciclos. Depois desative a regra de teste.

| Sintoma | Confira |
| --- | --- |
| A validação do webhook falhou | HTTPS válido, rota sem redirecionamento ou tela de login, verificador idêntico e serviço no modo conectado |
| O GET passou, mas o POST retorna 403 | App Secret do app responsável pelo webhook, cabeçalho de assinatura e corpo sem alterações |
| A conta está saudável e não há eventos | Funções dos testadores, acesso às mensagens no Instagram, permissões, campos do webhook e inscrição da conta na etapa 5 |
| A publicação não aparece | Execute `bash manage.sh media` e confira se a publicação pertence à conta conectada |
| Evento recebido sem envio | Motivo na linha do evento, palavra ativa, escopo da publicação, conversa em andamento, repetição e limites da Meta |

## 7. Mantenha o acesso

O [token gerado no painel](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started) tem validade de até 60 dias. A Meta permite [renovar um token de longa duração](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login) com pelo menos 24 horas de emissão, ainda válido e com a permissão `instagram_business_basic`.

Em uma **nova instalação conectada**, o instalador grava `MANOCHAT_TOKEN_REFRESH=auto` em `.env.live`. Em uma **instalação existente**, o campo ausente ou vazio mantém a renovação manual. Para mudar, defina `auto` ou `manual` e repita `bash install.sh live`. Se outro serviço já administra o token, mantenha `manual`. A demonstração nunca renova tokens.

O worker verifica a necessidade de renovação ao iniciar e a cada seis horas. Quando a validade ainda é desconhecida, ele aguarda pelo menos 24 horas após o cadastro ou a troca manual. Use um token recém-gerado para evitar que ele vença durante essa espera. Após a primeira renovação, **Configurações** mostra a validade informada pela Meta. A próxima tentativa ocorre quando faltarem dez dias ou menos.

O worker confirma a identidade antes da renovação e com o novo token. Uma falha mantém a credencial armazenada e permite outra tentativa no próximo ciclo. Uma troca manual ou desconexão feita nesse intervalo tem prioridade. Se o acesso vencer, for revogado ou continuar sem confirmação, gere outro token da mesma conta, abra **Configurações** e use **Validar e conectar**. Confira a saúde e os eventos. Repetir o instalador não troca o token de uma conta existente.

Para interromper o acesso, use **Desconectar localmente**, remova também a integração e as inscrições na Meta e revogue o token. Confira as cópias de segurança.

## Antes de operar com público real

Teste com os papéis permitidos pelo app. A Meta diferencia acesso padrão para contas que você administra e acesso avançado para contas de terceiros. Confira no painel os requisitos de verificação da empresa, política de privacidade, exclusão de dados, revisão das permissões, gravações de demonstração e publicação. Conclua todas as etapas exigidas para o caso de uso. A instalação local não concede aprovações. Consulte [acessos para mensagens](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api) e [revisão do app](https://developers.facebook.com/documentation/instagram-platform/create-an-instagram-app).
