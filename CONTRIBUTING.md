# Contribuir

Use dados inventados e contas de teste. Leia o [manual](docs/instalacao.md) e as [decisões de arquitetura](docs/adr/0001-instalacao-independente.md). Para relatar uma falha de segurança, siga [SECURITY.md](SECURITY.md).

## Antes de escrever código

Procure o assunto nas [issues](https://github.com/lbk-media-house/manochat/issues). Se o problema ainda não apareceu, [relate o erro ou proponha uma melhoria](https://github.com/lbk-media-house/manochat/issues/new/choose). Para uma mudança grande, descreva primeiro um caso de uso. Dá para contribuir também reproduzindo um erro na demonstração, melhorando o manual ou acrescentando um teste.

Se você não tem acesso de escrita, crie um fork e trabalhe em uma branch sua. Ao abrir o pull request, escolha `lbk-media-house/manochat` e a branch `main` como destino.

## Ambiente de desenvolvimento

Use Node.js 24, npm, Docker e Bash. Na raiz do projeto, execute os comandos abaixo.

```bash
npm ci --ignore-scripts
npm audit --audit-level=high
npm run lint
npm run typecheck
npm test
bash scripts/test-integration.sh
DATABASE_URL=postgres://localhost/build NEXT_TELEMETRY_DISABLED=1 npm run build
```

A integração cria e remove seu próprio contêiner PostgreSQL com armazenamento temporário. Ela aplica as migrações e executa os testes em série. Esses testes esvaziam tabelas, por isso use exclusivamente o banco descartável criado pelo script. O build só precisa de uma URL sintaticamente válida.

Para experimentar alterações, rode `bash install.sh` novamente e verifique a simulação, o login e os dois temas. Mantenha as cores em `app/globals.css` e use os componentes locais de `components/ui`. Para alterações no esquema, atualize `lib/db/schema.ts`, gere a migração com `npm run db:generate` e revise o SQL em um banco de teste.

## Enviar uma mudança

Crie uma branch com uma alteração por vez, documente o comportamento e inclua testes de sucesso e falha. Descreva o que mudou, como reproduzir e quais testes passaram. A integração contínua usa runners hospedados pelo GitHub, sem acesso ao servidor de nenhuma instalação. Não há deploy automático.

## Como uma contribuição entra no produto

Uma pessoa da manutenção revisa o impacto da mudança, os testes e a documentação. Se houver pedidos de ajuste, envie novos commits na mesma branch. A revisão considera a versão mais recente da proposta. Em mudanças de envio, descreva também o que acontece quando um webhook é repetido.

A branch `main` exige pull request, conversas resolvidas e a verificação `gate` aprovada com a base atualizada. O GitHub só libera essa verificação depois dos testes e da análise de segurança. O merge reúne os commits da proposta em um único commit. A equipe escolhe as [versões oficiais](docs/versoes.md) e cada instalação decide quando atualizar.
