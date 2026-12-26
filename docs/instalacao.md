# Manual de instalação

Use a demonstração para conhecer o fluxo. Para instalar com uma conta real, leia também [Criar o aplicativo na Meta](meta.md) antes de iniciar o modo conectado.

## 1. Prepare o computador

Use Linux, macOS ou WSL 2. Instale [Docker com o plugin Compose](https://docs.docker.com/compose/install/), Git, Bash, curl e OpenSSL. O arquivo opcional de instruções requer [Compose 2.24.0 ou superior](https://docs.docker.com/compose/how-tos/environment-variables/set-environment-variables/), mesmo quando você deixa as instruções padrão. Inicie o Docker. Confira no mesmo terminal em que vai instalar.

```bash
git --version
bash --version
docker info >/dev/null
docker compose version
curl --version
openssl version
```

A primeira construção baixa as imagens de Node.js e PostgreSQL e os pacotes públicos do npm. O Docker executa Node.js 24 e PostgreSQL 17. O banco fica na rede interna do Compose.

## 2. Baixe e execute

```bash
git clone https://github.com/lbk-media-house/manochat.git
cd manochat
bash install.sh
```

O e-mail identifica seu administrador local. Nenhuma mensagem de confirmação será enviada. Escolha uma senha de pelo menos 14 caracteres e no máximo 72 bytes. Os campos privados ficam ocultos enquanto você digita. O instalador recusa aspas simples e barras invertidas nesses campos. Guarde a senha no seu gerenciador.

O instalador cria o arquivo de configuração com acesso restrito, gera chaves aleatórias, constrói a imagem, inicia o banco, aplica migrações e cria o primeiro administrador. Quando a verificação passa, ele retira do arquivo a senha inicial e, na homologação, o token de acesso inicial. Depois, remove o contêiner de cadastro. Se houver falha antes disso, proteja o arquivo e o contêiner até resolver.

| Ambiente | Comando | Arquivo local | Endereço no servidor |
| --- | --- | --- | --- |
| Demonstração | `bash install.sh` | `.env.demo` | `127.0.0.1:3000` |
| Conta real | `bash install.sh live` | `.env.live` | `127.0.0.1:3001` |
| Teste conectado | `bash install.sh test` | `.env.test` | `127.0.0.1:3002` |

Cada ambiente tem seu próprio volume. O ambiente `live` começa sem conta do Instagram. Você [confirma o webhook e conecta a conta](meta.md#5-confirme-o-webhook-e-conecte-a-conta) no painel. A [homologação com visitantes](testes.md) exige credenciais próprias e começa com envios desativados. Use um de cada por máquina com a configuração padrão. Mantenha os arquivos de configuração junto da respectiva instalação. A troca de modo por edição de arquivo pode impedir a inicialização.

O histórico fica guardado por padrão. Antes de usar uma conta real, escolha [quais registros expiram e quando](operacao.md#escolha-o-que-expira).

## 3. Confira

Abra [localhost:3000](http://localhost:3000), entre, simule um comentário e confira **Eventos**. A [primeira regra](uso.md) usa a palavra `guia`. Para conferir pelo terminal, use a pasta do projeto.

```bash
docker compose --env-file .env.demo ps
curl -fsS http://127.0.0.1:3000/api/health
```

Espere três serviços em execução, chamados `web`, `worker` e `db`, e uma resposta com `ok` igual a `true`. O serviço `setup` é temporário.

## 4. Pare e retome

Para interromper a demonstração mantendo os dados, execute o comando abaixo.

```bash
docker compose --env-file .env.demo stop
```

Para retomar a demonstração, execute o instalador outra vez na mesma pasta. Ele recria o serviço temporário de preparação que os demais serviços exigem na partida.

```bash
bash install.sh
```

Para a conta conectada, use `.env.live` no comando de parada e `bash install.sh live` para retomar. O instalador conserva o cadastro e as regras. Guarde uma [cópia de segurança](operacao.md) antes de atualizar. Evite opções que removem volumes, como `down -v`.

## Diagnóstico

| Sintoma | O que conferir |
| --- | --- |
| Docker indisponível | Confira se o serviço iniciou e se seu usuário tem acesso. |
| Porta ocupada | Antes de repetir o instalador, edite `PORT` no arquivo gerado. Em demonstração, ajuste também a porta em `NEXTAUTH_URL` e no navegador. No modo conectado, ajuste o destino do proxy. |
| Cadastro falhou | Confira `docker compose --env-file .env.demo logs --tail 40 setup`. Em modo conectado use `.env.live`. Verifique os campos e o acesso à Meta. Corrija o arquivo em um editor privado e repita o comando. |
| Não consegue entrar | Use o endereço exato de `NEXTAUTH_URL`. Cinco tentativas inválidas em 15 minutos bloqueiam o e-mail. Espere 15 minutos sem novas tentativas. Confira o relógio para o segundo fator. |
| Saúde retorna 503 | Abra o **Diagnóstico** pela **Visão geral**. Se o painel não abrir, veja `docker compose --env-file .env.demo logs --tail 40 web worker`. Confira o banco e o worker. No modo conectado confira também o token, os envios e a fila. |
| A regra nova ainda não aparece | Confira se a regra está ativa e se vale para a publicação usada no teste. O worker consulta as regras ao processar cada evento novo. |
| Perdi o arquivo de configuração | Restaure a cópia protegida junto do banco. Gerar outra chave mestra impede a leitura dos dados cifrados anteriormente. |

Para pedir ajuda, informe etapa, sistema operacional, versão, código HTTP e uma descrição sem dados pessoais. Não cole arquivos de configuração, logs integrais, mensagens, capturas do painel ou a saída de `docker compose config`.
