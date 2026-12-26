# 0015. Primeira conta pelo painel

Decisão aceita. Muda o cadastro inicial descrito nas decisões [0004](0004-login-unificado.md) e [0007](0007-login-pelo-painel.md).

O instalador `live` não pede mais o token da conta. Ele cria o acesso da administração, e a primeira conta entra pelo painel, com o login do Instagram ou com um token colado. A homologação continua recebendo o token na instalação, porque atende uma única conta e começa com envios desligados.

**Os dados do app vêm do ambiente até existir uma conta.** O tipo de login, o ID do app e o verificador do webhook são os mesmos para todas as contas e ficam gravados em cada uma. Antes da primeira, o servidor lê `MANOCHAT_IG_LOGIN`, `META_APP_ID` e `IG_WEBHOOK_VERIFY_TOKEN`. Depois, vale o que está no banco. `INSTAGRAM_APP_ID` e `META_LOGIN_CONFIG_ID` continuam vindo do ambiente, porque só o login pelo painel usa esses valores.

**O webhook pode ser confirmado antes da conta.** A Meta confere o endereço ao salvar a configuração. Quando a conta é conectada, a inscrição nos eventos já encontra o webhook pronto.

**Uma instalação à espera da primeira conta é saudável**, desde que tenha quem entre no painel, o ID e o segredo do app e um verificador válido. O instalador depende dessa resposta para terminar. Se já houve contas e nenhuma está ativa, a saúde continua indicando falha. Um banco vazio por engano não passa por instalação nova: a senha inicial já saiu do arquivo, e a preparação falha antes de o painel iniciar.

`IG_ACCESS_TOKEN` continua aceito no ambiente `live` por quem automatiza a instalação. Nesse caso, todas as contas liberadas no token são cadastradas.
