"use strict";

const assert = require("node:assert/strict");
const { Pool } = require("pg");
const { isIPv4 } = require("node:net");
const {
  randomBytes,
  createHash,
} = require("node:crypto");

const ExcelJS = require("exceljs");

const {
  criarVinculoPreparacaoNotas,
} = require(
  "./importacoes/vincular-preparacao-notas.cjs"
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

const {
  registrarPreparacaoPostgresql,
} = require(
  "./importacoes/gateway-postgresql-preparacoes.cjs"
);

const {
  confirmarPreparacaoPostgresql,
} = require(
  "./importacoes/gateway-postgresql-confirmacao.cjs"
);

const USUARIO =
  "85000000-0000-4000-8000-000000000001";

const OUTRO_USUARIO =
  "85000000-0000-4000-8000-000000000002";

const COLABORADOR =
  "85000000-0000-4000-8000-000000000021";

const FILIAL =
  "85000000-0000-4000-8000-000000000011";

function exigirCI() {
  assert.equal(process.env.GITHUB_ACTIONS, "true");
  assert.equal(process.env.CI, "true");

  assert(process.env.GITHUB_RUN_ID);

  assert.equal(
    process.env.EXCELENCIA_NOTAS_TESTE_FICTICIO,
    "1"
  );

  for (const variavel of [
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_PROJECT_REF",
    "DATABASE_URL",
  ]) {
    assert(!process.env[variavel]);
  }

  assert(
    isIPv4(
      process.env.EXCELENCIA_CI_PG_HOST || ""
    )
  );

  for (const variavel of [
    "EXCELENCIA_CI_PREPARADOR_PASSWORD",
    "EXCELENCIA_CI_CONFIRMADOR_PASSWORD",
  ]) {
    assert.match(
      process.env[variavel] || "",
      /^[a-f0-9]{64}$/
    );
  }
}

function criarPool(usuario, senha) {
  return new Pool({
    host: process.env.EXCELENCIA_CI_PG_HOST,
    port: 5432,
    database: "excelencia5_homologacao",
    user: usuario,
    password: senha,
    max: 2,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 5000,
    statement_timeout: 15000,
    ssl: false,
  });
}

async function validarLogin(pool, login) {
  const resposta = await pool.query(`
    SELECT
      current_user AS usuario,
      session_user AS sessao,
      current_database() AS banco,
      rolsuper,
      rolbypassrls,
      rolcreaterole,
      rolcreatedb,
      rolreplication
    FROM pg_catalog.pg_roles
    WHERE rolname = current_user
  `);

  assert.equal(resposta.rows.length, 1);

  const r = resposta.rows[0];

  assert.equal(r.usuario, login);
  assert.equal(r.sessao, login);

  assert.equal(
    r.banco,
    "excelencia5_homologacao"
  );

  for (const campo of [
    "rolsuper",
    "rolbypassrls",
    "rolcreaterole",
    "rolcreatedb",
    "rolreplication",
  ]) {
    assert.equal(r[campo], false);
  }
}

async function executar() {
  exigirCI();

  const preparador = criarPool(
    "excelencia_preparador_gateway_ci",
    process.env.EXCELENCIA_CI_PREPARADOR_PASSWORD
  );

  const confirmador = criarPool(
    "excelencia_confirmador_gateway_ci",
    process.env.EXCELENCIA_CI_CONFIRMADOR_PASSWORD
  );

  try {

    await validarLogin(
      preparador,
      "excelencia_preparador_gateway_ci"
    );

    await validarLogin(
      confirmador,
      "excelencia_confirmador_gateway_ci"
    );

    console.log(
      "APROVADO: logins TCP distintos e restritos."
    );

    const acesso = await confirmador.query(`
      SELECT
        pg_has_role(
          current_user,
          'excelencia_notas_executor_ci',
          'MEMBER'
        ) AS assume_executor
    `);

    assert.equal(
      acesso.rows[0].assume_executor,
      false
    );

    // Confere os privilegios apos assumir
    // exatamente o papel operacional.

    const cliente = await confirmador.connect();

    try {
      await cliente.query("BEGIN");

      await cliente.query(
        "SET LOCAL ROLE excelencia_notas_confirmador_ci"
      );

      const permissoes = await cliente.query(`
        SELECT
          has_function_privilege(
            current_user,
            'public.confirmar_importacao_notas_pilares(text,jsonb,text,text)',
            'EXECUTE'
          ) AS rpc_anterior,

          has_table_privilege(
            current_user,
            'public.preparacoes_notas',
            'SELECT'
          ) AS leitura,

          has_any_column_privilege(
            current_user,
            'public.preparacoes_notas',
            'UPDATE'
          ) AS atualizacao,

          has_table_privilege(
            current_user,
            'public.notas_mensais',
            'INSERT'
          ) AS escrita_notas
      `);

      for (
        const valor of Object.values(
          permissoes.rows[0]
        )
      ) {
        assert.equal(valor, false);
      }

      await cliente.query("ROLLBACK");

    } finally {
      cliente.release(true);
    }

    console.log(
      "APROVADO: bypass e acesso direto bloqueados."
    );

    const livro = new ExcelJS.Workbook();

    const aba = livro.addWorksheet("Modelo");

    aba.addRow(["PRODUTIVIDADE"]);

    aba.addRow([
      "MÊS|DATA",
      "SEGMENTO",
      "FILIAL",
      "NOME",
      "MATRÍCULA",
      "NOTA",
    ]);

    aba.addRow([
      "01/2027",
      "Florestal",
      "CI50",
      "Motorista ficticio A",
      "CI50A",
      88,
    ]);

    const buffer = Buffer.from(
      await livro.xlsx.writeBuffer()
    );

    const chave = randomBytes(32);

    const lote = {
      tipo: "produtividade",
      arquivoNome: "gateway-confirmacao-real-ci.xlsx",

      sha256: createHash("sha256")
        .update(buffer)
        .digest("hex"),

      quantidade: 1,
      novasPotenciais: 1,
      somentePreparacao: true,
      prontoParaRevalidacaoTransacional: true,
      comparacaoNotasVisiveisConcluida: true,
      necessitaAutorizacaoTransacional: true,
      necessitaRevalidacaoTransacional: true,
      coberturaGlobalVerificada: false,
      podeGravar: false,
      gravacaoExecutada: false,

      registros: [{
        linha: 3,
        colaboradorId: COLABORADOR,
        filialId: FILIAL,
        competencia: "2027-01-01",
        segmento: "Florestal",
        nota: 88,
        fonteDirigibilidade: null,
      }],
    };

    const vinculo =
      criarVinculoPreparacaoNotas({
        usuarioId: USUARIO,
        buffer,
        lote,
        chave,
      });

    const envelope =
      criarEnvelopeTemporalNotas({
        vinculoConfiavel: vinculo,
        chave,
      });

    const preparacao =
      await persistirEnvelopePreparacaoNotas({
        envelope,
        usuarioId: USUARIO,
        chave,

        inserir: registro =>
          registrarPreparacaoPostgresql({
            pool: preparador,
            registro,
          }),
      });

    assert.equal(
      preparacao.persistenciaConfirmada,
      true
    );

    assert.equal(
      preparacao.gravacaoExecutada,
      false
    );

    console.log(
      "APROVADO: preparacao criptografica persistida."
    );

    const entrada = {
      pool: confirmador,
      preparacaoId: preparacao.identificador,
      usuarioId: USUARIO,
      buffer,
      lote,
      chave,
    };

    // Usuario autorizado para o mesmo pilar,
    // mas que nao possui esta preparacao.

    await assert.rejects(
      confirmarPreparacaoPostgresql({
        ...entrada,
        usuarioId: OUTRO_USUARIO,
      }),
      { code: "42501" }
    );

    console.log(
      "APROVADO: preparacao alheia bloqueada."
    );

    // Mesmos bytes, mas registro adulterado.

    await assert.rejects(
      confirmarPreparacaoPostgresql({
        ...entrada,
        lote: {
          ...lote,
          registros: [{
            ...lote.registros[0],
            nota: 99,
          }],
        },
      }),
      { code: "22023" }
    );

    console.log(
      "APROVADO: registro adulterado bloqueado."
    );

    // Chave valida em tamanho, mas diferente.

    const chaveDivergente = Buffer.from(chave);
    chaveDivergente[0] ^= 1;

    await assert.rejects(
      confirmarPreparacaoPostgresql({
        ...entrada,
        chave: chaveDivergente,
      }),
      { code: "22023" }
    );

    console.log(
      "APROVADO: HMAC divergente bloqueado."
    );

    // Duas confirmacoes simultaneas.
    // Apenas uma pode concluir a transacao.

    const resultados = await Promise.allSettled([
      confirmarPreparacaoPostgresql(entrada),
      confirmarPreparacaoPostgresql(entrada),
    ]);

    const sucessos = resultados.filter(
      item => item.status === "fulfilled"
    );

    const falhas = resultados.filter(
      item => item.status === "rejected"
    );

    assert.equal(sucessos.length, 1);
    assert.equal(falhas.length, 1);

    assert.equal(
      falhas[0].reason.code,
      "42501"
    );

    const resultado = sucessos[0].value;

    assert.equal(
      resultado.preparacaoId,
      preparacao.identificador
    );

    assert.equal(resultado.inseridos, 1);

    assert.equal(
      resultado.preparacaoConsumida,
      true
    );

    assert.equal(
      resultado.gravacaoExecutada,
      true
    );

    console.log(
      "APROVADO: confirmacao concorrente unica."
    );

    await assert.rejects(
      confirmarPreparacaoPostgresql(entrada),
      { code: "42501" }
    );

    console.log(
      "APROVADO: replay posterior ao COMMIT bloqueado."
    );

    await validarLogin(
      confirmador,
      "excelencia_confirmador_gateway_ci"
    );

    const sessao = await confirmador.query(`
      SELECT nullif(
        current_setting(
          'request.jwt.claim.sub',
          true
        ),
        ''
      ) AS identidade
    `);

    assert.equal(
      sessao.rows[0].identidade,
      null
    );

    console.log(
      "APROVADO: papel e identidade restaurados."
    );

  } finally {
    await Promise.all([
      preparador.end(),
      confirmador.end(),
    ]);
  }

  console.log(
    "GATEWAY DE CONFIRMACAO TCP APROVADO."
  );
}

executar().catch(erro => {
  console.error(
    "FALHA GATEWAY CONFIRMACAO CI:",
    erro.code || "",
    erro.message
  );

  process.exitCode = 1;
});
