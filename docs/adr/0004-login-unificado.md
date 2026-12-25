# 0004. Uma conta e um tipo de login por instalação

Decisão aceita. O limite de uma conta e a recusa de listas com várias contas foram substituídos pela decisão [0005](0005-varias-contas.md). O recebimento manual da credencial deixou de ser o único caminho com a decisão [0007](0007-login-pelo-painel.md).

O [login unificado da Meta](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/migration-guide) usa um token de usuário do sistema que pode dar acesso a várias contas. O ManoChat continua atendendo uma conta profissional por instalação e recebendo a credencial manualmente. O operador seleciona o tipo de login na instalação. Não há serviço OAuth para terceiros.

Com `unified`, a aplicação consulta `/me/assigned_instagram_accounts` em `graph.facebook.com` na versão v27.0. Exige uma resposta com uma única conta e sem indicação de outras páginas. Usa o ID dessa conta para mensagens, mídias e inscrições. A troca do token é manual. Com `instagram`, preserva o acesso pelo usuário do Instagram em `graph.instagram.com` e a opção de renovação automática em `live`. O cliente nunca tenta a mesma credencial nos dois hosts.

A migração 0011 registra o login direto nas contas existentes. A ausência de `MANOCHAT_IG_LOGIN` mantém esse padrão. O cadastro e as operações conectadas verificam se o tipo de login coincide com o banco. Para trocar de fluxo, use uma instalação separada. Para reverter, restaure a versão e o banco anteriores juntos. Veja o [guia de conexão](../meta.md) e o [procedimento de homologação](../testes.md).
