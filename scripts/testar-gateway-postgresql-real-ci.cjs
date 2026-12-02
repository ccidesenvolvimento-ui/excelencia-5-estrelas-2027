"use strict";

const assert = require("node:assert/strict");
const { Pool } = require("pg");
const { isIPv4 } = require("node:net");
const { randomBytes } = require("node:crypto");

const {
  registrarPreparacaoPostgresql,
} = require(
  "./importacoes/gateway-postgresql-preparacoes.cjs"
);

const {
  criarEnvelopeTemporalNotas,
} = require(
  "./importacoes/envelope-temporal-notas.cjs"
);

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
    process.env.SUPABASE_PROJECT_REF ||
    process.env.DATABASE_URL ||
    !isIPv4(process.env.EXCELENCIA_CI_PG_HOST || "") ||
    !/^[a-f0-9]{64}$/.test(
      process.env.EXCELENCIA_CI_PG_PASSWORD || ""
    )
  ) {
    throw new Error(
      "Conexao permitida somente no CI descartavel."
    );
  }
}

const USUARIO =
  "83000000-0000-4000-8000-000000000001";

const LOGIN = "excelencia_preparador_login_ci";

async function executar() {
  exigirCI();

  const pool = new Pool({
    host: process.env.EXCELENCIA_CI_PG_HOST,
    port: 5432,
    database: "excelencia5_homologacao",
    user: LOGIN,
    password:
      process.env.EXCELENCIA_CI_PG_PASSWORD,
    max: 1,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 5000,
    statement_timeout: 10000,
    ssl: false,
  });

  try {
    const identidade = await pool.query(`
      SELECT
        current_user AS usuario,
        session_user AS sessao,
        current_database() AS banco,
        r.rolsuper AS superusuario,
        r.rolcreaterole AS cria_papeis,
        r.rolcreatedb AS cria_bancos,
        r.rolbypassrls AS ignora_rls
      FROM pg_catalog.pg_roles r
      WHERE r.rolname = current_user
    `);

    assert.equal(identidade.rows.length, 1);

    const i = identidade.rows[0];

    assert.equal(i.usuario, LOGIN);
    assert.equal(i.sessao, LOGIN);
    assert.equal(
      i.banco,
      "excelencia5_homologacao"
    );

    assert.equal(i.superusuario, false);
    assert.equal(i.cria_papeis, false);
    assert.equal(i.cria_bancos, false);
    assert.equal(i.ignora_rls, false);

    console.log(
      "APROVADO: conexao TCP com login restrito."
    );

    await assert.rejects(
      pool.query(
        "SELECT * FROM public.preparacoes_notas"
      ),
      erro => erro.code === "42501"
    );

    console.log(
      "APROVADO: leitura direta bloqueada."
    );

    const chave = randomBytes(32);

    const vinculo = {
      versao: 1,
      usuarioId: USUARIO,
      tipo: "produtividade",
      arquivoNome: "gateway-real-ci.xlsx",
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
      chave,
    });

    let chamadas = 0;

    const inserir = async registro => {
      chamadas++;

      return registrarPreparacaoPostgresql({
        pool,
        registro,
      });
    };

    const resultado =
      await persistirEnvelopePreparacaoNotas({
        envelope,
        usuarioId: USUARIO,
        chave,
        inserir,
      });

    assert.equal(
      resultado.persistenciaConfirmada,
      true
    );

    assert.equal(resultado.podeGravar, false);
    assert.equal(resultado.gravacaoExecutada, false);
    assert.equal(chamadas, 1);

    console.log(
      "APROVADO: preparacao registrada com COMMIT."
    );

    // O mesmo identificador nao pode ser inserido
    // novamente apos uma transacao concluida.
    await assert.rejects(
      persistirEnvelopePreparacaoNotas({
        envelope,
        usuarioId: USUARIO,
        chave,
        inserir,
      }),
      erro => erro.code === "23505"
    );

    assert.equal(chamadas, 2);

    console.log(
      "APROVADO: duplicidade rejeitada."
    );

    const restaurado = await pool.query(`
      SELECT
        current_user AS usuario,
        session_user AS sessao
    `);

    assert.equal(
      restaurado.rows[0].usuario,
      LOGIN
    );

    assert.equal(
      restaurado.rows[0].sessao,
      LOGIN
    );

    await assert.rejects(
      pool.query(
        "SELECT * FROM public.preparacoes_notas"
      ),
      erro => erro.code === "42501"
    );

    console.log(
      "APROVADO: papel restaurado apos transacao."
    );
  } finally {
    await pool.end();
  }

  console.log(
    "APROVADO: conexao PostgreSQL encerrada."
  );
}

executar().catch(erro => {
  console.error(
    "FALHA GATEWAY CI:",
    erro.code || "",
    erro.message
  );

  process.exitCode = 1;
});
