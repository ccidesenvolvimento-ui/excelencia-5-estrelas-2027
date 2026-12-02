"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");

const {
  criarEnvelopeTemporalNotas,
} = require("./importacoes/envelope-temporal-notas.cjs");

const {
  persistirEnvelopePreparacaoNotas,
} = require(
  "./importacoes/persistir-envelope-preparacao-notas.cjs"
);

function exigirCI() {
  if (
    process.env.GITHUB_ACTIONS !== "true" ||
    process.env.CI !== "true" ||
    !process.env.GITHUB_RUN_ID ||
    process.env.SUPABASE_URL ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_PROJECT_REF
  ) {
    throw new Error("Exige PostgreSQL descartavel do CI.");
  }
}

const USUARIO =
  "82000000-0000-4000-8000-000000000001";

const CHAVE = Buffer.alloc(32, 0x52);
const AGORA = Date.now();

function executarSQL(sql) {
  exigirCI();

  const processo = spawnSync(
    "docker",
    [
      "compose",
      "--env-file", ".env.homologacao",
      "-f", "compose.homologacao.yml",
      "exec", "-T", "db",
      "psql",
      "-X",
      "-U", "excelencia5_app",
      "-d", "excelencia5_homologacao",
      "-v", "ON_ERROR_STOP=1",
      "-c", "SET excelencia.ci_descartavel = 'true'",
      "-f", "/dev/stdin",
    ],
    {
      input: sql,
      encoding: "utf8",
      maxBuffer: 1024 * 1024,
    }
  );

  if (processo.error || processo.status !== 0) {
    throw new Error(
      processo.error?.message ||
      processo.stderr ||
      "Falha no PostgreSQL descartavel."
    );
  }

  return (
    (processo.stdout || "") +
    (processo.stderr || "")
  );
}

async function executar() {
  exigirCI();

  const vinculo = {
    versao: 1,
    usuarioId: USUARIO,
    tipo: "produtividade",
    arquivoNome: "node-restrito-ci.xlsx",
    sha256: "a".repeat(64),
    resumoRegistros: "b".repeat(64),
    assinatura: "c".repeat(64),
    quantidade: 1,
    somenteIntegridade: true,
    coberturaGlobalVerificada: false,
    podeGravar: false,
    gravacaoExecutada: false,
  };

  const envelope = criarEnvelopeTemporalNotas({
    vinculoConfiavel: vinculo,
    chave: CHAVE,
    agoraMs: AGORA,
  });

  let chamadas = 0;

  const resultado = await persistirEnvelopePreparacaoNotas({
    envelope,
    usuarioId: USUARIO,
    chave: CHAVE,
    agoraMs: AGORA + 1,

    inserir: async registro => {
      chamadas++;

      const dados = Buffer.from(
        JSON.stringify(registro),
        "utf8"
      ).toString("hex");

      assert.match(dados, /^[a-f0-9]+$/);

      const sql = `
BEGIN;

DO $$
BEGIN
  IF current_database() <>
       'excelencia5_homologacao'
     OR current_user <> 'excelencia5_app'
     OR current_setting(
       'excelencia.ci_descartavel', true
     ) IS DISTINCT FROM 'true'
  THEN
    RAISE EXCEPTION 'Banco CI incorreto';
  END IF;
END $$;

INSERT INTO auth.users(id)
VALUES ('${USUARIO}');

SET LOCAL ROLE excelencia_notas_preparador_ci;

DO $$
DECLARE
  v_registro jsonb :=
    pg_catalog.convert_from(
      pg_catalog.decode('${dados}', 'hex'),
      'UTF8'
    )::jsonb;

  v_id text;
BEGIN
  IF current_user <>
     'excelencia_notas_preparador_ci'
  THEN
    RAISE EXCEPTION 'Papel incorreto';
  END IF;

  v_id :=
    public.registrar_preparacao_notas_interna(
      v_registro
    );

  IF v_id IS DISTINCT FROM
     v_registro->>'identificador'
  THEN
    RAISE EXCEPTION 'Identificador divergente';
  END IF;

  RAISE NOTICE
    'APROVADO: Node utilizou papel restrito';
END $$;

RESET ROLE;

DO $$
BEGIN
  IF (
    SELECT count(*)
    FROM public.preparacoes_notas
    WHERE usuario_id = '${USUARIO}'::uuid
  ) <> 1 THEN
    RAISE EXCEPTION 'Persistencia inconsistente';
  END IF;

  RAISE NOTICE
    'APROVADO: registro confirmado na transacao';
END $$;

ROLLBACK;
`;

      const saida = executarSQL(sql);

      assert.match(
        saida,
        /APROVADO: Node utilizou papel restrito/
      );

      assert.match(
        saida,
        /APROVADO: registro confirmado na transacao/
      );

      return {
        identificador: registro.identificador,
      };
    },
  });

  assert.equal(chamadas, 1);
  assert.equal(resultado.persistenciaConfirmada, true);
  assert.equal(resultado.podeGravar, false);
  assert.equal(resultado.gravacaoExecutada, false);

  const verificacao = executarSQL(`
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.preparacoes_notas
    WHERE usuario_id = '${USUARIO}'::uuid
  ) OR EXISTS (
    SELECT 1
    FROM auth.users
    WHERE id = '${USUARIO}'::uuid
  ) THEN
    RAISE EXCEPTION 'Fixtures nao revertidos';
  END IF;

  RAISE NOTICE 'APROVADO: rollback integral';
END $$;
`);

  assert.match(
    verificacao,
    /APROVADO: rollback integral/
  );

  console.log("APROVADO: Node -> funcao restrita -> PostgreSQL.");
  console.log("APROVADO: identidade restrita validada.");
  console.log("APROVADO: rollback integral.");
  console.log("SEM GRAVACAO CORPORATIVA.");
  console.log("SEM CONFIRMACAO HTTP.");
}

executar().catch(erro => {
  console.error("FALHA:", erro.message);
  process.exitCode = 1;
});
