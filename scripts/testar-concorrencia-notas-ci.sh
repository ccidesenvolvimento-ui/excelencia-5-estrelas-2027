#!/usr/bin/env bash
set -euo pipefail

# Exclusivo do runner descartavel do GitHub Actions.
# NUNCA executar contra PostgreSQL corporativo.

test "${CI:-}" = "true"
test "${GITHUB_ACTIONS:-}" = "true"
test -n "${GITHUB_RUN_ID:-}"
test -f .env.homologacao
test -z "${SUPABASE_URL:-}"
test -z "${SUPABASE_SERVICE_ROLE_KEY:-}"
test -z "${SUPABASE_PROJECT_REF:-}"

COMPOSE="compose.homologacao.yml"
ENVFILE=".env.homologacao"

executar_sql() {
  docker compose \
    --env-file "$ENVFILE" \
    -f "$COMPOSE" \
    exec -T db \
    psql -X -U excelencia5_app \
    -d excelencia5_homologacao \
    -v ON_ERROR_STOP=1 "$@"
}

TMP_DIR="$(mktemp -d)"
P1=""
P2=""

limpar() {
  if [ -n "$P1" ]; then
    kill "$P1" 2>/dev/null || true
    wait "$P1" 2>/dev/null || true
  fi

  if [ -n "$P2" ]; then
    kill "$P2" 2>/dev/null || true
    wait "$P2" 2>/dev/null || true
  fi

  rm -rf "$TMP_DIR"
}

trap limpar EXIT

echo "=== TESTE CI: DUAS SESSOES POSTGRESQL ==="

cat > "$TMP_DIR/preparar.sql" <<'SQL'
BEGIN;

-- A funcao nao pode ter EXECUTE permanente.
DO $$
BEGIN
  IF has_function_privilege(
    'authenticated',
    'public.confirmar_importacao_notas_pilares(text,jsonb,text,text)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'RPC exposta antes do teste';
  END IF;
END $$;

INSERT INTO auth.users(id) VALUES
('76000000-0000-4000-8000-000000000001');

INSERT INTO public.perfis(
  usuario_id,nome,administrador,ativo
) VALUES (
  '76000000-0000-4000-8000-000000000001',
  'Importador concorrente ficticio',false,true
);

INSERT INTO public.permissoes_usuario(
  usuario_id,permissao
) VALUES (
  '76000000-0000-4000-8000-000000000001',
  'importar:produtividade'
);

INSERT INTO public.empresas(
  id,codigo,nome
) VALUES (
  '76000000-0000-4000-8000-000000000010',
  'E76','Empresa ficticia concorrencia'
);

INSERT INTO public.filiais(
  id,empresa_id,codigo,nome,ativa
) VALUES (
  '76000000-0000-4000-8000-000000000011',
  '76000000-0000-4000-8000-000000000010',
  'F76','Filial ficticia',true
);

INSERT INTO public.filiais_usuario(
  usuario_id,filial_id
) VALUES (
  '76000000-0000-4000-8000-000000000001',
  '76000000-0000-4000-8000-000000000011'
);

INSERT INTO public.colaboradores(
  id,empresa_id,filial_id,matricula,nome,
  participa_programa,categoria_id,categorizacao_status
) VALUES (
  '76000000-0000-4000-8000-000000000021',
  '76000000-0000-4000-8000-000000000010',
  '76000000-0000-4000-8000-000000000011',
  'M76A','Motorista ficticio',
  true,1,'manual'
);

INSERT INTO public.historico_categorias(
  colaborador_id,categoria_id,origem,
  competencia_inicio
) VALUES (
  '76000000-0000-4000-8000-000000000021',
  1,'manual','2027-01-01'
);

-- Somente no banco descartavel. O cleanup do workflow
-- elimina o banco e esta concessao.
GRANT EXECUTE ON FUNCTION
  public.confirmar_importacao_notas_pilares(
    text,jsonb,text,text
  ) TO authenticated;

COMMIT;
SQL

executar_sql < "$TMP_DIR/preparar.sql"

echo "--- SESSAO 1: INSERIR E MANTER TRANSACAO ABERTA ---"

cat > "$TMP_DIR/primeira.sql" <<'SQL'
BEGIN;

SET LOCAL ROLE authenticated;

SELECT set_config(
  'request.jwt.claim.sub',
  '76000000-0000-4000-8000-000000000001',
  true
);

SELECT public.confirmar_importacao_notas_pilares(
  'produtividade',
  jsonb_build_array(
    jsonb_build_object(
      'linha',3,
      'colaboradorId',
        '76000000-0000-4000-8000-000000000021',
      'filialId',
        '76000000-0000-4000-8000-000000000011',
      'competencia','2027-03-01',
      'segmento','Florestal',
      'nota',91.25,
      'fonteDirigibilidade',NULL
    )
  ),
  'concorrencia-primeira.xlsx',
  repeat('a',64)
);

\echo PRIMEIRA_CONFIRMADA

-- Mantem a nota nao commitada enquanto
-- a segunda conexao tenta confirmar.
SELECT pg_sleep(8);

COMMIT;
SQL

cat > "$TMP_DIR/segunda.sql" <<'SQL'
BEGIN;

SET LOCAL lock_timeout = '20s';
SET LOCAL ROLE authenticated;

SELECT set_config(
  'request.jwt.claim.sub',
  '76000000-0000-4000-8000-000000000001',
  true
);

SELECT public.confirmar_importacao_notas_pilares(
  'produtividade',
  jsonb_build_array(
    jsonb_build_object(
      'linha',3,
      'colaboradorId',
        '76000000-0000-4000-8000-000000000021',
      'filialId',
        '76000000-0000-4000-8000-000000000011',
      'competencia','2027-03-01',
      'segmento','Florestal',
      'nota',92.50,
      'fonteDirigibilidade',NULL
    )
  ),
  'concorrencia-segunda.xlsx',
  repeat('b',64)
);

COMMIT;
SQL

executar_sql < "$TMP_DIR/primeira.sql" \
  > "$TMP_DIR/primeira.log" 2>&1 &

P1=$!

# Espera a primeira RPC concluir, mas ANTES do COMMIT.
marcador=0

for i in $(seq 1 80); do
  if grep -q 'PRIMEIRA_CONFIRMADA' \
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
  echo "FALHA: primeira sessao nao atingiu checkpoint."
  exit 1
fi

echo "OK: primeira nota inserida sem COMMIT."

echo "--- SESSAO 2: TENTAR A MESMA NOTA ---"

executar_sql < "$TMP_DIR/segunda.sql" \
  > "$TMP_DIR/segunda.log" 2>&1 &

P2=$!

# A segunda deve falhar quando a primeira
# concluir sua transacao.
if wait "$P2"; then
  echo "FALHA: segunda confirmacao foi aceita."
  cat "$TMP_DIR/segunda.log"
  exit 1
else
  resultado_segunda=$?
fi

P2=""

if [ "$resultado_segunda" -ne 3 ]; then
  echo "FALHA: segunda sessao saiu com erro inesperado."
  cat "$TMP_DIR/segunda.log"
  exit 1
fi

if ! grep -q \
  'Nota existente: sobrescrita proibida' \
  "$TMP_DIR/segunda.log"; then
  echo "FALHA: rejeicao nao foi por nota existente."
  cat "$TMP_DIR/segunda.log"
  exit 1
fi

if ! wait "$P1"; then
  echo "FALHA: primeira transacao nao confirmou."
  cat "$TMP_DIR/primeira.log"
  exit 1
fi

P1=""

echo "OK: segunda confirmacao rejeitada por duplicidade."

echo "--- VERIFICAR INTEGRIDADE FINAL ---"

cat > "$TMP_DIR/verificar.sql" <<'SQL'
DO $$
DECLARE
  v_colaborador uuid :=
    '76000000-0000-4000-8000-000000000021';
  v_usuario uuid :=
    '76000000-0000-4000-8000-000000000001';
BEGIN
  IF (
    SELECT count(*)
    FROM public.notas_mensais
    WHERE colaborador_id = v_colaborador
      AND competencia = DATE '2027-03-01'
      AND estrela = 'produtividade'
      AND nota = 91.25
  ) <> 1 THEN
    RAISE EXCEPTION 'Nota final incorreta';
  END IF;

  IF (
    SELECT count(*)
    FROM public.importacoes
    WHERE criado_por = v_usuario
      AND tipo = 'produtividade'
      AND estado = 'confirmada'
      AND sha256 IN (
        repeat('a',64),
        repeat('b',64)
      )
  ) <> 1 THEN
    RAISE EXCEPTION 'Quantidade de importacoes incorreta';
  END IF;

  IF (
    SELECT count(*)
    FROM public.auditoria
    WHERE usuario_id = v_usuario
      AND acao = 'importacao_nota_inclusao'
  ) <> 1 THEN
    RAISE EXCEPTION 'Quantidade de auditorias incorreta';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.importacoes
    WHERE sha256 = repeat('b',64)
  ) THEN
    RAISE EXCEPTION 'Segunda tentativa deixou importacao';
  END IF;
END $$;
SQL

executar_sql < "$TMP_DIR/verificar.sql"

echo "APROVADO: duas conexoes independentes."
echo "APROVADO: primeira transacao concluida."
echo "APROVADO: segunda transacao rejeitada."
echo "APROVADO: apenas uma nota persistida."
echo "APROVADO: apenas uma importacao confirmada."
echo "APROVADO: apenas um registro de auditoria."
echo "AMBIENTE: PostgreSQL descartavel do GitHub Actions."
