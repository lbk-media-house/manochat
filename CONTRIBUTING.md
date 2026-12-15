# Contribuir

Use dados inventados e contas de teste. Leia o [manual](docs/instalacao.md) e as [decisões de arquitetura](docs/adr/0001-instalacao-independente.md). Para relatar uma falha de segurança, siga [SECURITY.md](SECURITY.md).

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
