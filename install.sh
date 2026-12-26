#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
for tool in docker openssl curl; do
  command -v "$tool" >/dev/null || { echo "Instale $tool e tente de novo."; exit 1; }
done
docker compose version >/dev/null
docker info >/dev/null 2>&1 || { echo 'Inicie o Docker e confira o acesso.'; exit 1; }
mode=${1:-demo}
[[ "$mode" == demo || "$mode" == live || "$mode" == test ]] || { echo 'Uso: bash install.sh [demo|live|test]'; exit 1; }
file=".env.$mode"
unset COMPOSE_PROJECT_NAME COMPOSE_FILE MANOCHAT_MODE PORT NEXTAUTH_URL ADMIN_EMAIL ADMIN_PASSWORD
unset IG_WEBHOOK_VERIFY_TOKEN DB_PASSWORD MASTER_KEY NEXTAUTH_SECRET META_APP_ID META_APP_SECRET INSTAGRAM_APP_ID META_LOGIN_CONFIG_ID
unset IG_ACCESS_TOKEN MANOCHAT_IG_LOGIN MANOCHAT_TOKEN_REFRESH MANOCHAT_RECOVER_COMMENTS MANOCHAT_API_TOKEN LLM_BASE_URL LLM_API_KEY LLM_MODEL
unset MANOCHAT_RETENTION_EVENTS_DAYS MANOCHAT_RETENTION_MODERATION_DAYS MANOCHAT_RETENTION_DEDUP_DAYS MANOCHAT_RETENTION_AUTH_DAYS
read_private() {
  local value
  read -rsp "$1 " value
  echo >&2
  [[ -n "$value" && "$value" != *"'"* && "$value" != *\\* ]] || { echo 'Valor vazio ou com aspas simples ou barra invertida.' >&2; return 1; }
  printf -v "$2" '%s' "$value"
}
if [[ -L "$file" ]]; then echo "Use um arquivo local para a configuração."; exit 1; fi
if [[ ! -e "$file" ]]; then
  read -rp 'E-mail do administrador: ' email
  [[ "$email" =~ ^[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$ ]] || { echo 'E-mail inválido.'; exit 1; }
  password='' confirmation=''
  read_private 'Crie uma senha (mínimo 14 caracteres, máximo 72 bytes):' password
  read_private 'Repita a senha:' confirmation
  chars=${#password}
  bytes=$(printf '%s' "$password" | wc -c)
  [[ "$password" == "$confirmation" && "$chars" -ge 14 && "$bytes" -le 72 ]] || { echo 'Confira a senha e sua confirmação.'; exit 1; }
  url=http://localhost:3000
  port=3000
  verify=$(openssl rand -hex 32)
  if [[ "$mode" != demo ]]; then
    read -rp 'Origem pública HTTPS do painel, sem barra final: ' url
    [[ "$url" =~ ^https://[a-zA-Z0-9.-]+$ ]] || { echo 'Use uma origem HTTPS sem caminho.'; exit 1; }
    port=3001
    if [[ "$mode" == test ]]; then port=3002; fi
    read -rp 'Login da API (unified para login unificado ou instagram para login direto): ' login
    [[ "$login" == unified || "$login" == instagram ]] || { echo 'Escolha unified ou instagram.'; exit 1; }
    read -rp 'ID do aplicativo no painel da Meta: ' app
    [[ "$app" =~ ^[0-9]+$ ]] || exit 1
    secret='' token='' login_id=''
    if [[ "$login" == unified ]]; then
      read_private 'Segredo do app da Meta que assina os webhooks:' secret
      id_name=META_LOGIN_CONFIG_ID
      id_label='ID da configuração de login'
      token_label='Token de usuário do sistema para uma única conta do Instagram:'
    else
      read_private 'Instagram App Secret que assina os webhooks:' secret
      id_name=INSTAGRAM_APP_ID
      id_label='ID do app do Instagram'
      token_label='Token da conta do Instagram:'
    fi
    if [[ "$mode" == test ]]; then
      read_private "$token_label" token
    else
      read -rp "$id_label (deixe em branco para conectar com um token no painel): " login_id
      [[ "$login_id" =~ ^[0-9]*$ ]] || { echo 'Use só os números do ID.'; exit 1; }
    fi
    read_private 'Verificador do webhook que você guardou (mínimo 32 caracteres):' verify
    [[ ${#verify} -ge 32 ]] || { echo 'Verificador curto.'; exit 1; }
  fi
  set -C
  {
    printf 'COMPOSE_PROJECT_NAME=manochat-%s\nMANOCHAT_MODE=%s\nPORT=%s\nNEXTAUTH_URL=%s\n' "$mode" "$mode" "$port" "$url"
    printf "ADMIN_EMAIL='%s'\nADMIN_PASSWORD='%s'\nIG_WEBHOOK_VERIFY_TOKEN='%s'\n" "$email" "$password" "$verify"
    printf 'DB_PASSWORD=%s\nMASTER_KEY=%s\nNEXTAUTH_SECRET=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" "$(openssl rand -hex 32)"
    printf 'MANOCHAT_RETENTION_EVENTS_DAYS=\nMANOCHAT_RETENTION_MODERATION_DAYS=\nMANOCHAT_RETENTION_DEDUP_DAYS=\nMANOCHAT_RETENTION_AUTH_DAYS=\n'
    if [[ "$mode" != demo ]]; then
      printf 'MANOCHAT_IG_LOGIN=%s\n' "$login"
      if [[ "$mode" == test || "$login" == unified ]]; then
        printf 'MANOCHAT_TOKEN_REFRESH=manual\n'
      else
        printf 'MANOCHAT_TOKEN_REFRESH=auto\n'
      fi
      [[ "$mode" == test ]] || printf 'MANOCHAT_RECOVER_COMMENTS=on\n'
      printf "META_APP_ID=%s\nMETA_APP_SECRET='%s'\n" "$app" "$secret"
      if [[ "$mode" == test ]]; then printf "IG_ACCESS_TOKEN='%s'\n" "$token"; else printf '%s=%s\n' "$id_name" "$login_id"; fi
    fi
  } > "$file"
  set +C
fi
chmod 600 "$file"
grep -qx "MANOCHAT_MODE=$mode" "$file" && grep -qx "COMPOSE_PROJECT_NAME=manochat-$mode" "$file" || exit 1
compose=(docker compose --env-file "$file" -p "manochat-$mode")
"${compose[@]}" build setup
"${compose[@]}" up --no-build -d
port=$(sed -n 's/^PORT=//p' "$file")
[[ "$port" =~ ^[0-9]+$ ]] || exit 1
for ((i=0;i<60;i++)); do
  if curl -fsS "http://127.0.0.1:$port/api/health" >/dev/null 2>&1; then
    if grep -qE '^(ADMIN_PASSWORD|IG_ACCESS_TOKEN)=' "$file"; then
      clean=$(mktemp "$file.XXXXXX")
      grep -vE '^(ADMIN_PASSWORD|IG_ACCESS_TOKEN)=' "$file" > "$clean"
      mv "$clean" "$file"
      "${compose[@]}" rm -f setup >/dev/null
    fi
    echo "ManoChat iniciado em $(sed -n 's/^NEXTAUTH_URL=//p' "$file")"
    [[ "$mode" != live || -z "${email:-}" ]] || echo 'Configure o webhook na Meta, entre no painel e conecte a primeira conta em Configurações.'
    exit 0
  fi
  sleep 2
done
echo 'Confira a seção de diagnóstico do manual de instalação.'
exit 1
