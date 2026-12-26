# ManoChat

Configure respostas privadas no Instagram. Você escolhe as palavras, as mensagens e as publicações em que cada regra vale. Também pode [definir quando enviar](docs/uso.md#quando-enviar-a-dm) para a conta inteira ou para cada regra. O painel mostra quais pedidos foram atendidos, quais ficaram para revisão e por quê.

O ManoChat roda no seu servidor. Cada instalação atende uma ou várias contas profissionais do Instagram, com uma ou mais pessoas no painel. A demonstração funciona com dados fictícios, sem credenciais da Meta e sem serviço de IA.

## Experimente no computador

Você precisa de Git, Bash, Docker com Compose 2.24.0 ou posterior, OpenSSL e curl. No Windows, use o terminal do WSL 2 com Docker disponível.

```bash
git clone https://github.com/lbk-media-house/manochat.git
cd manochat
bash install.sh
```

1. Informe o e-mail de acesso e crie uma senha. O instalador gera as chaves e prepara o banco.
2. Abra [localhost:3000](http://localhost:3000) e entre com esses dados. Deixe o segundo fator vazio no primeiro acesso.
3. Em **Visão geral**, mantenha `guia` e clique em **Simular comentário**. Atualize **Eventos** para ver o resultado. Com a configuração inicial, um comentário como `já recebi o guia` fica para revisão.

**Para conectar sua conta**, siga o [guia da Meta](docs/meta.md). Uma instalação separada começa sem regras ativas. Você escolhe quando habilitar os envios e pode [incluir outras contas](docs/meta.md#8-inclua-outras-contas) depois.

## Escolha seu próximo passo

| Quero | Onde encontrar |
| --- | --- |
| Instalar, parar ou solucionar um erro | [Manual de instalação](docs/instalacao.md) |
| Criar o aplicativo, validar o webhook e renovar o token | [Configurar o Instagram](docs/meta.md) |
| Testar DMs com uma lista de visitantes | [Homologação isolada](docs/testes.md) |
| Criar regras e revisar os pedidos | [Usar o painel](docs/uso.md) |
| Acompanhar seguidores e publicações | [Métricas do Instagram](docs/uso.md#acompanhar-as-métricas) |
| Proteger os dados, atualizar e recuperar a instalação | [Operação e privacidade](docs/operacao.md) |
| Integrar outro sistema ou configurar IA | [Integrações opcionais](docs/integracoes.md) |
| Alterar o código e rodar os testes | [Contribuir](CONTRIBUTING.md) |

A aplicação usa Next.js, TypeScript, PostgreSQL e pg-boss. O painel usa shadcn/ui com Base UI, estilo Nova e temas claro e escuro. [Como a aplicação funciona](docs/adr/0001-instalacao-independente.md).

## Licença e segurança

[Apache 2.0](LICENSE). Consulte os [avisos de terceiros](THIRD-PARTY-NOTICES.md). Para comunicar uma falha de segurança, use o [canal privado](SECURITY.md).
