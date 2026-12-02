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
    throw new Error("Exige CI descartavel sem credenciais corporativas.");
  }
}

const USUARIO =
  "78000000-0000-4000-8000-000000000001";

const CHAVE = Buffer.alloc(32, 0x51);
const AGORA = Date.now();

const vinculo = {
  versao: 1,
  usuarioId: USUARIO,
  tipo: "produtividade",
  arquivoNome: "persistencia-ci.xlsx",
  sha256: "a".repeat(64),
  resumoRegistros: "b".repeat(64),
  assinatura: "c".repeat(64),
  quantidade: 1,
  somenteIntegridade: true,
  coberturaGlobalVerificada: false,
  podeGravar: false,
  gravacaoExecutada: false,
};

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

  if (
    processo.error ||
    processo.status !== 0
  ) {
    throw new Error(
      `PostgreSQL CI falhou: ${
        processo.error?.message ||
        processo.stderr ||
        "Erro desconhecido"
      }`
    );
  }

  return (processo.stdout || "") +
    (processo.stderr || "");
}

async function executar() {
  exigirCI();

  const envelope = criarEnvelopeTemporalNotas({
    vinculoConfiavel: vinculo,
    chave: CHAVE,
    agoraMs: AGORA,
  });

  let execucoes = 0;

  const resultado = await persistirEnvelopePreparacaoNotas({
    envelope,
    usuarioId: USUARIO,
    chave: CHAVE,
    agoraMs: AGORA + 1,

    inserir: async registro => {
      execucoes++;

      // A entrada e transportada como JSON em hexadecimal.
      // Nenhum valor de registro e interpolado como SQL.
      const hexadecimal = Buffer
        .from(JSON.stringify(registro), "utf8")
        .toString("hex");

      assert.match(hexadecimal, /^[a-f0-9]+$/);

      const sql = `
BEGIN;

DO $$
DECLARE
  v_registro jsonb :=
    convert_from(
      decode('${hexadecimal}', 'hex'),
      'UTF8'
    )::jsonb;

  v_id text;
  v_quantidade integer;
BEGIN
  IF current_database()
      <> 'excelencia5_homologacao'
    OR current_user <> 'excelencia5_app'
    OR current_setting(
      'excelencia.ci_descartavel', true
    ) IS DISTINCT FROM 'true'
  THEN
    RAISE EXCEPTION 'Banco de CI inesperado';
  END IF;

  IF to_regclass(
    'public.preparacoes_notas'
  ) IS NULL THEN
    RAISE EXCEPTION
      'Tabela candidata nao aplicada';
  END IF;

  IF has_table_privilege(
    'authenticated',
    'public.preparacoes_notas',
    'INSERT'
  ) THEN
    RAISE EXCEPTION
      'Escrita direta indevidamente autorizada';
  END IF;

  INSERT INTO auth.users(id)
  VALUES (
    (v_registro->>'usuario_id')::uuid
  );

  INSERT INTO public.preparacoes_notas (
    identificador,
    usuario_id,
    tipo,
    arquivo_nome,
    sha256,
    resumo_registros,
    assinatura_vinculo,
    quantidade,
    criado_em,
    expira_em
  )
  VALUES (
    v_registro->>'identificador',
    (v_registro->>'usuario_id')::uuid,
    v_registro->>'tipo',
    v_registro->>'arquivo_nome',
    v_registro->>'sha256',
    v_registro->>'resumo_registros',
    v_registro->>'assinatura_vinculo',
    (v_registro->>'quantidade')::integer,
    (v_registro->>'criado_em')::timestamptz,
    (v_registro->>'expira_em')::timestamptz
  )
  RETURNING identificador INTO v_id;

  SELECT count(*)
  INTO v_quantidade
  FROM public.preparacoes_notas
  WHERE identificador = v_id
    AND usuario_id =
      (v_registro->>'usuario_id')::uuid
    AND sha256 = v_registro->>'sha256'
    AND resumo_registros =
      v_registro->>'resumo_registros'
    AND assinatura_vinculo =
      v_registro->>'assinatura_vinculo'
    AND consumido_em IS NULL
    AND importacao_id IS NULL;

  IF v_quantidade <> 1
     OR v_id IS DISTINCT FROM
        v_registro->>'identificador'
  THEN
    RAISE EXCEPTION
      'Persistencia PostgreSQL inconsistente';
  END IF;

  RAISE NOTICE
    'APROVADO: registro Node inserido no PostgreSQL';
END $$;

-- Nao persistir nenhum dado do teste.
ROLLBACK;
`;

      const saida = executarSQL(sql);

      assert.match(
        saida,
        /APROVADO: registro Node inserido no PostgreSQL/
      );

      return {
        identificador: registro.identificador,
      };
    },
  });

  assert.equal(execucoes, 1);
  assert.equal(resultado.persistenciaConfirmada, true);
  assert.equal(resultado.podeGravar, false);
  assert.equal(resultado.gravacaoExecutada, false);

  const verificacao = executarSQL(`
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.preparacoes_notas
    WHERE usuario_id =
      '${USUARIO}'::uuid
  ) OR EXISTS (
    SELECT 1
    FROM auth.users
    WHERE id = '${USUARIO}'::uuid
  ) THEN
    RAISE EXCEPTION
      'Fixtures permaneceram apos ROLLBACK';
  END IF;

  RAISE NOTICE 'APROVADO: rollback integral';
END $$;
`);

  assert.match(
    verificacao,
    /APROVADO: rollback integral/
  );

  console.log("APROVADO: Node → PostgreSQL descartavel.");
  console.log("APROVADO: registro validado no banco.");
  console.log("APROVADO: rollback integral.");
  console.log("SEM GRAVACAO CORPORATIVA.");
  console.log("SEM CONFIRMACAO HTTP.");
}

executar().catch(erro => {
  console.error("FALHA:", erro.message);
  process.exitCode = 1;
});
