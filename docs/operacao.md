# Operação e privacidade

## O que guardar

Proteja os arquivos `.env.demo` e `.env.live` com acesso exclusivo à conta do serviço. Eles ficam fora do Git e da imagem. Restrinja também o acesso ao Docker e aos backups. Evite exportar variáveis com os mesmos nomes no shell ao executar o Compose.

| Variável | Função |
| --- | --- |
| `COMPOSE_PROJECT_NAME`, `MANOCHAT_MODE` | Isolam os serviços e volumes de cada ambiente |
| `PORT`, `NEXTAUTH_URL` | Porta local e origem canônica do painel |
| `DB_PASSWORD` | Acesso ao PostgreSQL interno. O Compose monta a variável `DATABASE_URL` dos serviços. |
| `MASTER_KEY` | Chave de 32 bytes em hexadecimal para AES-256-GCM. Preserve a original junto do plano de recuperação. |
| `NEXTAUTH_SECRET` | Protege as sessões. A troca invalida as sessões existentes. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Cadastro do primeiro administrador. Alterar esses campos não redefine um usuário existente. |
| `META_APP_ID`, `META_APP_SECRET` | Identificam o app e validam a assinatura do webhook |
| `IG_WEBHOOK_VERIFY_TOKEN` | Verificador escolhido pelo operador. Se mudar, repita a validação no painel da Meta. |
| `IG_ACCESS_TOKEN` | Autorização inicial. Depois do cadastro, use **Configurações** para substituir o token. |
| `MANOCHAT_API_TOKEN`, `LLM_*` | [Integrações opcionais](integracoes.md) |

## Dados e retenção

O PostgreSQL armazena o cadastro, o hash da senha, o token do Instagram e o segredo TOTP cifrados, os códigos de recuperação protegidos e o verificador do webhook. O verificador é consultado como texto. Os textos de mensagens, nomes de usuário, IDs, regras, legendas e decisões de moderação também ficam legíveis no banco. Use armazenamento e cópias cifrados.

Na inicialização e depois diariamente, o worker remove eventos finalizados recebidos há mais de 30 dias, decisões de moderação e registros de deduplicação com mais de 30 dias, tentativas de autenticação com mais de sete dias e cadastros TOTP provisórios vencidos. Eventos pendentes, cadastro, regras, mídias e configuração continuam na base. A lista de publicações é um cache local de até 60 páginas de 50 itens por sincronização. Uma publicação removida na origem pode permanecer no cache.

Defina uma política de retenção para mídia, fila, logs e backups. Para atender a pedidos de exclusão, localize os registros associados à conta, ao remetente e à publicação, confira também ações de moderação, provedores opcionais e cópias. O produto não automatiza todo esse processo. Mantenha informações de contato, privacidade e exclusão de dados disponíveis aos usuários.

## Supervisão

```bash
docker compose --env-file .env.live ps
curl -fsS http://127.0.0.1:3001/api/live
curl -fsS http://127.0.0.1:3001/api/health
docker compose --env-file .env.live logs --tail 40 worker
```

O primeiro endpoint verifica a aplicação web. O segundo retorna 503 se o banco ou o worker falhar, se a fila atrasar mais de 15 minutos ou se ocorrerem pelo menos três falhas recentes de envio em uma hora. No modo conectado, também requer conta ativa e identidade confirmada nos últimos 90 minutos. O worker valida a cada hora. Confirme a entrega real de eventos após mudanças na Meta, pois a saúde não verifica a assinatura da conta no webhook.

Use uma origem HTTPS dedicada, controle acesso ao painel, monitore falhas e aplique limites de tráfego no proxy. Evite registrar URLs com parâmetros de busca. O painel usa sessões com validade de 30 dias e permite ativar autenticação por aplicativo. Guarde os códigos de recuperação antes de fechar a tela. A instalação não envia e-mails de redefinição.

## Backup, atualização e recuperação

Guarde em local privado o commit instalado, o arquivo de configuração e uma cópia do banco. Execute na pasta do repositório com um diretório de backup externo protegido. O exemplo cria um arquivo novo na pasta acima do projeto. Transfira para armazenamento cifrado e teste a restauração.

```bash
umask 077
git rev-parse HEAD
backup=$(mktemp ../manochat-backup.XXXXXXXX)
docker compose --env-file .env.live exec -T db pg_dump -U manochat -Fc manochat > "$backup"
docker compose --env-file .env.live exec -T db pg_restore --list < "$backup" >/dev/null
```

Verifique se todos os comandos passaram. Para atualizar, leia as mudanças, selecione uma versão revisada e execute `bash install.sh live`. Repita as verificações de saúde. Para demo, troque o arquivo por `.env.demo` e use `bash install.sh`.

Para recuperar, use um servidor isolado com saída de rede bloqueada para a Meta. Baixe o mesmo commit e as imagens antes do isolamento. Restaure o arquivo de configuração original com permissão 600. Confirme que o volume de destino está vazio e que a variável `backup` aponta para a cópia correta. Suba apenas o banco e espere que esteja saudável.

```bash
docker compose --env-file .env.live up -d --wait db
docker compose --env-file .env.live exec -T db pg_restore -U manochat --exit-on-error --single-transaction --no-owner -d manochat < "$backup"
```

Verifique as tabelas, as regras, a fila e os eventos pendentes antes de reativar a saída. Uma cópia antiga pode conter envios ainda pendentes. Pare a instalação anterior antes de reativar a substituta. Ao retomar o serviço, execute `bash install.sh live`, confira o acesso e faça um teste controlado. Para reverter uma atualização incompatível, recupere juntos o commit e o banco anteriores.
