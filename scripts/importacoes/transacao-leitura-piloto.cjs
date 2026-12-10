"use strict";

const {
  limitarConcorrenciaPiloto
} = require("./limitar-concorrencia-piloto.cjs");


const { Client } = require("pg");
const { isIPv4 } = require("node:net");

const {
  criarClienteLeituraPiloto,
} = require("./cliente-leitura-piloto.cjs");

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LOGIN = "excelencia_leitor_login_piloto";
const PAPEL = "excelencia_notas_leitor_piloto";

async function executarLeituraPilotoInterna({
  env = process.env,
  usuarioId,
  executar,
}) {

  if (
    env.EXCELENCIA_NOTAS_AMBIENTE !== "piloto" ||
    env.EXCELENCIA_NOTAS_PILOTO_ENABLED !== "true" ||
    env.EXCELENCIA_AUTH_GUARD_ENABLED !== "true" ||
    env.EXCELENCIA_PILOTO_PG_HOST !== "postgres.piloto.example" ||
    env.EXCELENCIA_PILOTO_PG_DATABASE !== "excelencia5_piloto" ||
    env.EXCELENCIA_PILOTO_PG_PORT !== "5432" ||
    !isIPv4(env.EXCELENCIA_PILOTO_PG_IP || "") ||
    !/^[a-f0-9]{64}$/.test(
      env.EXCELENCIA_PILOTO_PG_LEITOR_PASSWORD || ""
    ) ||
    typeof env.EXCELENCIA_PILOTO_PG_CA !== "string" ||
    !env.EXCELENCIA_PILOTO_PG_CA.includes(
      "-----BEGIN CERTIFICATE-----"
    ) ||
    env.CI || env.GITHUB_ACTIONS || env.GITHUB_RUN_ID ||
    env.SUPABASE_URL || env.SUPABASE_SERVICE_ROLE_KEY ||
    env.SUPABASE_PROJECT_REF || env.DATABASE_URL ||
    env.EXCELENCIA_NOTAS_TESTE_FICTICIO ||
    env.EXCELENCIA_NOTAS_PERSISTENCIA_CI === "true" ||
    env.EXCELENCIA_NOTAS_CONFIRMACAO_CI === "true" ||
    typeof usuarioId !== "string" ||
    !UUID.test(usuarioId) ||
    typeof executar !== "function"
  ) {
    throw new Error("Leitura piloto nao autorizada.");
  }

  const c = new Client({
    host: env.EXCELENCIA_PILOTO_PG_IP,
    port: 5432,
    database: "excelencia5_piloto",
    user: LOGIN,
    password: env.EXCELENCIA_PILOTO_PG_LEITOR_PASSWORD,
    ssl: {
      rejectUnauthorized: true,
      servername: "postgres.piloto.example",
      ca: env.EXCELENCIA_PILOTO_PG_CA,
    },
    connectionTimeoutMillis: 5000,
    statement_timeout: 15000,
    idle_in_transaction_session_timeout: 15000,
    application_name: "excelencia2027-leitura-piloto",
  });

  let conectado = false;
  let ativo = false;

  try {

    await c.connect();
    conectado = true;

    const identidade = await c.query(`
      SELECT
        current_database() AS banco,
        current_user AS papel,
        session_user AS login,
        current_setting('row_security') AS rls,
        current_setting('default_transaction_read_only') AS leitura,
        r.rolsuper,
        r.rolbypassrls,
        r.rolinherit,
        r.rolcreaterole,
        r.rolcreatedb,
        r.rolreplication,
        (
          SELECT ssl FROM pg_catalog.pg_stat_ssl
          WHERE pid = pg_backend_pid()
        ) AS tls
      FROM pg_catalog.pg_roles r
      WHERE r.rolname = current_user
    `);

    const i = identidade.rows[0];

    if (
      identidade.rows.length !== 1 ||
      i.banco !== "excelencia5_piloto" ||
      i.papel !== LOGIN || i.login !== LOGIN ||
      i.rls !== "on" || i.leitura !== "on" ||
      i.tls !== true ||
      [
        i.rolsuper, i.rolbypassrls, i.rolinherit,
        i.rolcreaterole, i.rolcreatedb, i.rolreplication,
      ].some(v => v !== false)
    ) {
      throw new Error("Identidade de leitura inconsistente.");
    }

    await c.query(
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
    );

    await c.query("SET LOCAL ROLE " + PAPEL);

    const sessao = await c.query(
      "SELECT pg_catalog.set_config($1,$2,true) AS usuario",
      ["request.jwt.claim.sub", usuarioId.toLowerCase()]
    );

    if (sessao.rows[0]?.usuario !== usuarioId.toLowerCase()) {
      throw new Error("Identidade de usuario inconsistente.");
    }

    const papel = await c.query(`
      SELECT current_user AS papel,
        current_setting('transaction_read_only') AS leitura
    `);

    if (
      papel.rows[0]?.papel !== PAPEL ||
      papel.rows[0]?.leitura !== "on"
    ) {
      throw new Error("Transacao de leitura inconsistente.");
    }

    ativo = true;

    let filaConsultas = Promise.resolve();

    const cliente = criarClienteLeituraPiloto({

      query(sql, parametros) {

        if (!ativo) {
          throw new Error("Leitura encerrada.");
        }

        const consulta = filaConsultas.then(
          () => c.query(sql, parametros)
        );

        filaConsultas = consulta.then(
          () => undefined,
          () => undefined
        );

        return consulta;

      },

    });

    let resultado;

    try {

      resultado = await executar(cliente);

    } finally {

      ativo = false;

      await filaConsultas;

    }

    ativo = false;

    await c.query("ROLLBACK");

    return resultado;

  } finally {
    ativo = false;
    if (conectado) {
      await c.query("ROLLBACK").catch(() => {});
    }
    await c.end().catch(() => {});
  }
}


async function executarLeituraPiloto(entrada) {

  return limitarConcorrenciaPiloto(

    "leitura",

    () => executarLeituraPilotoInterna(entrada)

  );

}

module.exports = { executarLeituraPiloto };
