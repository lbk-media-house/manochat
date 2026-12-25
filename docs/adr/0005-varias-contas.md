# 0005. Várias contas por instalação

Decisão aceita. Substitui o limite de uma conta das decisões [0001](0001-instalacao-independente.md) e [0004](0004-login-unificado.md). As demais partes delas continuam valendo.

Uma instalação `live` atende várias contas profissionais do Instagram com o mesmo app da Meta, o mesmo tipo de login e o mesmo administrador. A demonstração e a homologação seguem com uma conta. Para usar outro app ou outro tipo de login, crie uma instalação separada.

Regras, configurações, publicações, eventos, moderação e registros de envio pertencem a uma conta. A migração 0012 troca a chave de publicações, publicações moderadas e decisões de moderação para incluir a conta, porque uma publicação em colaboração pode chegar às duas com os mesmos identificadores. O worker consulta sempre pela conta do evento e ignora o que vem de qualquer conta ativa da instalação, para que duas delas não respondam uma à outra.

O seletor do painel filtra a leitura e fica em um cookie. As ações que gravam recebem a conta mostrada na própria tela, para que a troca do seletor em outra aba não mude o destino. A API exige o campo `account` quando há mais de uma conta. Ela recusa o pedido em vez de escolher.

No login unificado, a aplicação segue até 20 páginas de `/me/assigned_instagram_accounts` e recusa a lista vazia, com repetição ou sem fim. A primeira instalação cadastra todas as contas do token. Depois, o administrador escolhe no painel quais incluir. O token fica no navegador entre a consulta e a escolha, sem cópia intermediária no servidor. Trocar um token compartilhado atualiza também as contas ativas que usavam o anterior e estão autorizadas no novo. No login direto, cada token atende uma conta.

A manutenção percorre as contas ativas. A falha de uma é registrada sem identificá-la no log e não interrompe as outras. A confirmação de identidade passa a ser gravada por conta em `accounts.validated_at`. A saúde da instalação falha se qualquer conta ativa estiver vencida ou sem confirmação recente. Uma conta desconectada de propósito deixa de contar, inclusive nas falhas recentes de envio. A mesma confirmação atualiza o nome de usuário, que identifica a conta na API e no painel.

Cada conta nova começa sem regras. Remover uma conta e seu histórico ainda não está disponível no painel. Os papéis de acesso por pessoa ficam para outra decisão. Para reverter, restaure juntos a versão e o banco anteriores.
