# ManoChat

Responda por mensagem privada a quem pedir um material no Instagram. Você define a palavra, a mensagem e, se quiser, a publicação em que a regra vale. O painel mostra quais pedidos foram atendidos, quais ficaram para revisão e por quê.

O ManoChat roda no seu servidor. Cada instalação atende uma conta profissional do Instagram e um administrador. A demonstração funciona com dados fictícios, sem credenciais da Meta e sem serviço de IA.

## Experimente no computador

Você precisa de Git, Bash, Docker com Compose v2, OpenSSL e curl. No Windows, use o terminal do WSL 2 com Docker disponível.

```bash
git clone https://github.com/lbk-media-house/manochat.git
cd manochat
bash install.sh
```

1. Informe o e-mail de acesso e crie uma senha. O instalador gera as chaves e prepara o banco.
2. Abra [localhost:3000](http://localhost:3000) e entre com esses dados. Deixe o segundo fator vazio no primeiro acesso.
3. Em **Visão geral**, mantenha `guia` e clique em **Simular comentário**. Atualize **Eventos** para ver o resultado. Teste outra frase para comparar.

**Para conectar sua conta**, siga o [guia da Meta](docs/meta.md). Uma instalação separada começa sem regras ativas. Você escolhe quando habilitar os envios.

## Escolha seu próximo passo

| Quero | Onde encontrar |
| --- | --- |
| Instalar, parar ou solucionar um erro | [Manual de instalação](docs/instalacao.md) |
| Criar o aplicativo, validar o webhook e renovar o token | [Configurar o Instagram](docs/meta.md) |
| Criar regras e revisar os pedidos | [Usar o painel](docs/uso.md) |
| Proteger os dados, atualizar e recuperar a instalação | [Operação e privacidade](docs/operacao.md) |
| Integrar outro sistema ou configurar IA | [Integrações opcionais](docs/integracoes.md) |
| Alterar o código e rodar os testes | [Contribuir](CONTRIBUTING.md) |

A aplicação usa Next.js, TypeScript, PostgreSQL e pg-boss. O painel usa shadcn/ui com Base UI, estilo Nova e temas claro e escuro. [Como a aplicação funciona](docs/adr/0001-instalacao-independente.md).

## Licença e segurança

[Apache 2.0](LICENSE). Consulte os [avisos de terceiros](THIRD-PARTY-NOTICES.md). Para comunicar uma falha de segurança, use o [canal privado](SECURITY.md).
