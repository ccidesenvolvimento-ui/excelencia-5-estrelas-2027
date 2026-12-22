#!/usr/bin/env bash
# Exclusivo laboratório local descartável. Pré-requisitos: build, PostgreSQL
# preparado (preparar.cjs e concorrencia.cjs), GoTrue migrado em banco separado.
set -euo pipefail
test "${EUL03_CLUSTER_DESCARTAVEL:-}" = SIM
: "${EUL03_RUNTIME:?diretório do laboratório}" "${EUL03_PGDATA:?data_directory isolado}"
R="$(realpath "$EUL03_RUNTIME")"
export EUL03_RUNTIME="$R"
# Nenhuma configuração herdada de outro projeto deve atingir os serviços locais.
while IFS= read -r nome; do
  case "$nome" in GOTRUE_*|SUPABASE_*|EXCELENCIA_*|NEXT_PUBLIC_*|DATABASE_URL|CI|GITHUB_ACTIONS|GITHUB_RUN_ID|NODE_TLS_REJECT_UNAUTHORIZED|API_EXTERNAL_URL) unset "$nome";; esac
done < <(compgen -e)
test "$(realpath "$EUL03_PGDATA")" = "$R/data"
test -f "$R/creds.json" && test -f "$R/auth-secrets.json"
# Verificar a instância e versão ANTES de iniciar serviço ou criar usuários.
node - <<'JS'
const{Client}=require("pg");const a=require("node:assert/strict");(async()=>{const c=new Client({host:"127.0.0.1",port:5432,user:"postgres",database:"postgres"});await c.connect();try{const r=(await c.query("select current_setting('data_directory') dir,current_setting('server_version_num')::int v")).rows[0];a.equal(r.dir,process.env.EUL03_PGDATA);a.ok(r.v>=170000&&r.v<180000)}finally{await c.end()}})().catch(e=>{console.error(e.message);process.exitCode=1})
JS
cleanup(){ for pid in "${APP:-}" "${AUTH:-}" "${TLS:-}"; do if test -n "$pid"; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi; done; }
trap cleanup EXIT
export GOTRUE_DB_DRIVER=postgres GOTRUE_DB_DATABASE_URL="postgres://supabase_auth_admin:$(node -p 'require(process.env.EUL03_RUNTIME+"/auth-secrets.json").password')@127.0.0.1:5432/eul03_auth_descartavel?sslmode=disable" GOTRUE_DB_NAMESPACE=auth GOTRUE_DB_MIGRATIONS_PATH="$R/auth-migrations" GOTRUE_JWT_SECRET="$(node -p 'require(process.env.EUL03_RUNTIME+"/auth-secrets.json").jwt')" GOTRUE_JWT_ADMIN_ROLES=service_role GOTRUE_JWT_AUD=authenticated GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated GOTRUE_JWT_ISSUER=https://auth.excelencia-piloto.example/auth/v1 GOTRUE_JWT_EXP=600 GOTRUE_API_HOST=127.0.0.1 GOTRUE_API_PORT=9999 API_EXTERNAL_URL=https://auth.excelencia-piloto.example/auth/v1 GOTRUE_SITE_URL=https://app.excelencia-piloto.example GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_MAILER_AUTOCONFIRM=true
"$R/gotrue" migrate >"$R/authmigrate.log" 2>&1
"$R/gotrue" serve >"$R/authserver.log" 2>&1 & AUTH=$!
openssl req -x509 -newkey rsa:2048 -nodes -keyout "$R/auth.key" -out "$R/auth.crt" -days 1 -subj '/CN=auth.excelencia-piloto.example' -addext 'subjectAltName=DNS:auth.excelencia-piloto.example' >/dev/null 2>&1
export EUL03_AUTH_KEY="$R/auth.key" EUL03_AUTH_CERT="$R/auth.crt" EUL03_AUTH_SECRETS="$R/auth-secrets.json" EUL03_PG_CA="$R/data/server.crt"
node scripts/usuarios/homologacao-eul03/proxy-auth.cjs >"$R/tls.log" 2>&1 & TLS=$!
unset CI GITHUB_ACTIONS GITHUB_RUN_ID SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY SUPABASE_PROJECT_REF DATABASE_URL NODE_TLS_REJECT_UNAUTHORIZED EXCELENCIA_NOTAS_TESTE_FICTICIO
export EXCELENCIA_NOTAS_AMBIENTE=piloto EXCELENCIA_NOTAS_PILOTO_ENABLED=true EXCELENCIA_AUTH_GUARD_ENABLED=true EXCELENCIA_PILOTO_AUTH_HTTP_ENABLED=true EXCELENCIA_USUARIOS_HTTP_ENABLED=true EXCELENCIA_USUARIOS_PG_ENABLED=true EXCELENCIA_USUARIOS_EDICAO_ENABLED=true EXCELENCIA_USUARIOS_CRIACAO_ENABLED=false EXCELENCIA_USUARIOS_AUTH_ENABLED=false
export EXCELENCIA_PILOTO_PG_HOST=postgres.piloto.example EXCELENCIA_PILOTO_PG_IP=127.0.0.1 EXCELENCIA_PILOTO_PG_DATABASE=excelencia5_piloto EXCELENCIA_PILOTO_PG_PORT=5432 EXCELENCIA_PILOTO_PG_CA="$(cat "$R/data/server.crt")"
export EXCELENCIA_USUARIOS_PG_PASSWORD="$(node -p 'require(process.env.EUL03_RUNTIME+"/creds.json").gateway')" EXCELENCIA_PILOTO_PG_LEITOR_PASSWORD="$(node -p 'require(process.env.EUL03_RUNTIME+"/creds.json").leitor')" EXCELENCIA_PILOTO_PG_RESOLVEDOR_PASSWORD="$(node -p 'require(process.env.EUL03_RUNTIME+"/creds.json").resolvedor')"
export EXCELENCIA_PILOTO_AUTH_HOST=auth.excelencia-piloto.example EXCELENCIA_PILOTO_AUTH_IP=127.0.0.1 EXCELENCIA_PILOTO_AUTH_PORT=8443 EXCELENCIA_PILOTO_AUTH_CA="$(cat "$R/auth.crt")" EXCELENCIA_PILOTO_APP_ORIGIN=https://app.excelencia-piloto.example NEXT_TELEMETRY_DISABLED=1
unset GOTRUE_DB_DATABASE_URL GOTRUE_JWT_SECRET
node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 39872 >"$R/next.log" 2>&1 & APP=$!
for i in {1..30}; do if curl -sf http://127.0.0.1:9999/health >/dev/null && curl -s http://127.0.0.1:39872/login >/dev/null; then break; fi; sleep .2; done
node scripts/usuarios/homologacao-eul03/http.cjs
