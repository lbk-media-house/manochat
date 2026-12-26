# 0012. API de leitura e servidor MCP

Decisão aceita.

Outro sistema ou um assistente de IA pode consultar contas, regras e métricas em `/api/v1/` e em `/api/mcp`. Nenhum dos dois altera regras nem envia mensagens.

**Uma lista só define o que se pode ler.** `lib/api/read.ts` descreve cada consulta com nome, campos aceitos e resultado. A API e o MCP saem dessa lista. Uma consulta nova entra nos dois e passa pelos mesmos testes.

**A leitura tem chaves próprias.** `MANOCHAT_API_TOKEN` cadastra regras e não abre a leitura. As chaves são criadas em **Configurações**, têm nome e validade e podem ser revogadas uma a uma. O banco guarda somente o resumo SHA-256 de um valor aleatório de 256 bits.

**Uma chave alcança todas as contas da instalação.** Ela equivale ao que um administrador vê em contas, regras e métricas. Mensagens recebidas, visitantes, tokens e endereços de relatório público ficam de fora das consultas.

**A leitura espera a vez.** No máximo duas consultas rodam ao mesmo tempo, porque o painel e o webhook dividem as mesmas conexões com o banco. As demais ficam na fila. Os resultados de uma regra podem ter até um minuto, como no relatório público.

**O servidor MCP não usa biblioteca.** Ele responde a poucos métodos, sem sessão, sem eventos e sem pedidos ao cliente. Atende a [revisão 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http) e as duas anteriores, que abrem com `initialize`. Se um dia precisar de sessão, assinatura de eventos ou OAuth, a troca pela biblioteca oficial passa a valer a pena.

**Não há OAuth.** O assistente precisa aceitar um cabeçalho próprio com a chave. Um cliente que só conecta por OAuth não funciona com este servidor.
