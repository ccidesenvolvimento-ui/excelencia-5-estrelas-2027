#!/usr/bin/env bash
set -euo pipefail

# EXCLUSIVAMENTE GITHUB ACTIONS COM POSTGRESQL DESCARTAVEL.
# NAO EXECUTAR CONTRA BANCO CORPORATIVO.
# Nao altera migrations, RPC ou permissoes.

test "${CI:-}" = "true"
test "${GITHUB_ACTIONS:-}" = "true"
test -n "${GITHUB_RUN_ID:-}"
test -f .env.homologacao

test -z "${SUPABASE_URL:-}"
test -z "${SUPABASE_SERVICE_ROLE_KEY:-}"
test -z "${SUPABASE_PROJECT_REF:-}"

COMPOSE="compose.homologacao.yml"
ENVFILE=".env.homologacao"
SCHEMA="ci_envelopes_12z1332"

executar_sql() {
  docker compose \
    --env-file "$ENVFILE" \
    -f "$COMPOSE" \
    exec -T db \
    psql -X \
    -U excelencia5_app \
    -d excelencia5_homologacao \
    -v ON_ERROR_STOP=1 "$@"
}

# Confere o destino da conexao antes de criar objetos.
DESTINO="$(
  executar_sql -At \
    -c "SELECT current_database()"
)"

test "$DESTINO" = "excelencia5_homologacao"

TMP_DIR="$(mktemp -d)"
P1=""
P2=""
CRIADO=0

limpar() {
  if [ -n "$P1" ]; then
    kill "$P1" 2>/dev/null || true
    wait "$P1" 2>/dev/null || true
  fi

  if [ -n "$P2" ]; then
    kill "$P2" 2>/dev/null || true
    wait "$P2" 2>/dev/null || true
  fi

  if [ "$CRIADO" = "1" ]; then
    executar_sql -c \
      "DROP SCHEMA IF EXISTS $SCHEMA CASCADE;" \
      || true
  fi

  rm -rf "$TMP_DIR"
}

trap limpar EXIT

echo "=== CONCORRENCIA DE ENVELOPES EM CI ==="

echo "--- CRIAR ESTRUTURA ISOLADA ---"

executar_sql <<SQL
CREATE SCHEMA $SCHEMA;

CREATE TABLE $SCHEMA.consumos (
  identificador uuid PRIMARY KEY,
  usuario_id uuid NOT NULL,
  consumido_em timestamptz NOT NULL
    DEFAULT clock_timestamp()
);
SQL

CRIADO=1

USUARIO="81000000-0000-4000-8000-000000000001"

# Executa duas conexoes independentes para o mesmo ID.
# Modo COMMIT: segunda deve retornar 0.
# Modo ROLLBACK: segunda deve retornar 1.
testar_cenario() {
  local modo="$1"
  local identificador="$2"
  local esperado="$3"

  echo "--- CENARIO: $modo ---"

  cat > "$TMP_DIR/primeira.sql" <<SQL
BEGIN;

SET LOCAL lock_timeout = '15s';

INSERT INTO $SCHEMA.consumos (
  identificador, usuario_id
) VALUES (
  '$identificador', '$USUARIO'
);

\\echo PRIMEIRA_RESERVOU

-- Mantem a transacao aberta para a disputa.
SELECT pg_sleep(5);

$modo;
SQL

  cat > "$TMP_DIR/segunda.sql" <<SQL
BEGIN;

SET LOCAL lock_timeout = '15s';

WITH tentativa AS (
  INSERT INTO $SCHEMA.consumos (
    identificador, usuario_id
  )
  VALUES (
    '$identificador', '$USUARIO'
  )
  ON CONFLICT (identificador) DO NOTHING
  RETURNING identificador
)
SELECT
  'RESULTADO_CONSUMO=' || count(*)
FROM tentativa;

COMMIT;
SQL

  executar_sql < "$TMP_DIR/primeira.sql" \
    > "$TMP_DIR/primeira.log" 2>&1 &
  P1=$!

  local marcador=0

  for i in $(seq 1 100); do
    if grep -q 'PRIMEIRA_RESERVOU' \
      "$TMP_DIR/primeira.log"; then
      marcador=1
      break
    fi

    if ! kill -0 "$P1" 2>/dev/null; then
      break
    fi

    sleep 0.1
  done

  if [ "$marcador" != "1" ]; then
    cat "$TMP_DIR/primeira.log"
    echo "FALHA: primeira conexao nao reservou."
    return 1
  fi

  executar_sql < "$TMP_DIR/segunda.sql" \
    > "$TMP_DIR/segunda.log" 2>&1 &
  P2=$!

  # Com a primeira transacao aberta, a segunda
  # deve aguardar a resolucao da chave UNIQUE.
  sleep 0.5

  if ! kill -0 "$P2" 2>/dev/null; then
    cat "$TMP_DIR/segunda.log"
    echo "FALHA: segunda conexao terminou cedo."
    return 1
  fi

  if grep -q 'RESULTADO_CONSUMO=' \
    "$TMP_DIR/segunda.log"; then
    cat "$TMP_DIR/segunda.log"
    echo "FALHA: consumo sem aguardar transacao."
    return 1
  fi

  echo "APROVADO: segunda conexao aguardou."

  if ! wait "$P1"; then
    cat "$TMP_DIR/primeira.log"
    echo "FALHA: primeira conexao."
    return 1
  fi

  P1=""

  if ! wait "$P2"; then
    cat "$TMP_DIR/segunda.log"
    echo "FALHA: segunda conexao."
    return 1
  fi

  P2=""

  if ! grep -q \
    "RESULTADO_CONSUMO=$esperado" \
    "$TMP_DIR/segunda.log"; then
    cat "$TMP_DIR/segunda.log"
    echo "FALHA: resultado incorreto."
    return 1
  fi

  echo "APROVADO: $modo => $esperado."
}

# Primeiro consumo confirmado.
# A segunda conexao deve inserir zero registros.
testar_cenario \
  "COMMIT" \
  "81000000-0000-4000-8000-000000000031" \
  "0"

# Primeiro consumo revertido.
# A segunda conexao pode assumir o identificador.
testar_cenario \
  "ROLLBACK" \
  "81000000-0000-4000-8000-000000000032" \
  "1"

echo "--- CONFERIR PERSISTENCIA ENTRE CONEXOES ---"

executar_sql <<SQL
DO \$\$
BEGIN
  IF (
    SELECT count(*)
    FROM $SCHEMA.consumos
  ) <> 2 THEN
    RAISE EXCEPTION
      'Quantidade final de consumos incorreta';
  END IF;

  IF (
    SELECT count(*)
    FROM $SCHEMA.consumos
    WHERE usuario_id = '$USUARIO'
  ) <> 2 THEN
    RAISE EXCEPTION
      'Identidade de consumo incorreta';
  END IF;
END
\$\$;
SQL

echo "APROVADO: duas conexoes independentes."
echo "APROVADO: conflito apos COMMIT."
echo "APROVADO: nova tentativa apos ROLLBACK."
echo "APROVADO: registros visiveis em nova conexao."
echo "AMBIENTE: PostgreSQL descartavel de CI."
echo "SEM CONFIRMACAO DE NOTAS."
