"use strict";

const {
  limitarConcorrenciaPiloto
} = require("./limitar-concorrencia-piloto.cjs");


const { Client } = require("pg");
const { isIPv4 } = require("node:net");

const EMISSOR = "excelencia-auth-piloto-20261204";
const LOGIN = "excelencia_identidade_login_piloto";
const PAPEL = "excelencia_identidade_resolvedor_piloto";

const UUID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

async function resolverIdentidadePilotoInterna({
  env = process.env,
  authUsuarioId,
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
      env.EXCELENCIA_PILOTO_PG_RESOLVEDOR_PASSWORD || ""
    ) ||
    typeof env.EXCELENCIA_PILOTO_PG_CA !== "string" ||
    !env.EXCELENCIA_PILOTO_PG_CA.includes(
      "-----BEGIN CERTIFICATE-----"
    ) ||
    env.EXCELENCIA_PILOTO_PG_CA.includes("PRIVATE KEY") ||
    env.CI ||
    env.GITHUB_ACTIONS ||
    env.GITHUB_RUN_ID ||
    env.EXCELENCIA_NOTAS_TESTE_FICTICIO ||
    env.EXCELENCIA_NOTAS_PERSISTENCIA_CI === "true" ||
    env.EXCELENCIA_NOTAS_CONFIRMACAO_CI === "true" ||
    env.SUPABASE_URL ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    env.SUPABASE_PROJECT_REF ||
    env.DATABASE_URL ||
    typeof authUsuarioId !== "string" ||
    !UUID.test(authUsuarioId)
  ) {
    throw new Error("Resolucao de identidade nao autorizada.");
  }

  const c = new Client({
    host: env.EXCELENCIA_PILOTO_PG_IP,
    port: 5432,
    database: "excelencia5_piloto",
    user: LOGIN,
    password: env.EXCELENCIA_PILOTO_PG_RESOLVEDOR_PASSWORD,

    ssl: {
      rejectUnauthorized: true,
      servername: "postgres.piloto.example",
      ca: env.EXCELENCIA_PILOTO_PG_CA,
    },

    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
    idle_in_transaction_session_timeout: 10000,
    application_name: "excelencia2027-identidade",
  });

  let conectado = false;

  try {

    await c.connect();

    conectado = true;

    const r = await c.query(`
      SELECT
        current_user AS papel,
        session_user AS login,
        current_database() AS banco,
        current_setting('row_security') AS rls,
        current_setting('default_transaction_read_only') AS leitura,
        p.rolsuper,
        p.rolbypassrls,
        p.rolinherit,
        p.rolcreaterole,
        p.rolcreatedb,
        p.rolreplication,
        (
          SELECT ssl FROM pg_catalog.pg_stat_ssl
          WHERE pid = pg_backend_pid()
        ) AS tls
      FROM pg_catalog.pg_roles p
      WHERE p.rolname = current_user
    `);

    const i = r.rows[0];

    if (
      r.rows.length !== 1 ||
      i.papel !== LOGIN ||
      i.login !== LOGIN ||
      i.banco !== "excelencia5_piloto" ||
      i.rls !== "on" ||
      i.leitura !== "on" ||
      i.tls !== true ||
      [
        i.rolsuper,
        i.rolbypassrls,
        i.rolinherit,
        i.rolcreaterole,
        i.rolcreatedb,
        i.rolreplication,
      ].some(v => v !== false)
    ) {
      throw new Error("Conexao de identidade inconsistente.");
    }

    const membros = await c.query(`
      SELECT p.rolname
      FROM pg_catalog.pg_auth_members m
      JOIN pg_catalog.pg_roles p
        ON p.oid = m.roleid
      JOIN pg_catalog.pg_roles l
        ON l.oid = m.member
      WHERE l.rolname = session_user
        AND m.set_option IS TRUE
        AND m.inherit_option IS FALSE
        AND m.admin_option IS FALSE
    `);

    if (
      membros.rows.length !== 1 ||
      membros.rows[0].rolname !== PAPEL
    ) {
      throw new Error("Vinculo de papel inconsistente.");
    }

    await c.query("BEGIN READ ONLY");

    await c.query("SET LOCAL ROLE " + PAPEL);

    const sessao = await c.query(`
      SELECT
        current_user AS papel,
        session_user AS login,
        current_setting('transaction_read_only') AS leitura
    `);

    if (
      sessao.rows[0]?.papel !== PAPEL ||
      sessao.rows[0]?.login !== LOGIN ||
      sessao.rows[0]?.leitura !== "on"
    ) {
      throw new Error("Sessao do resolvedor inconsistente.");
    }

    const resultado = await c.query(`
      SELECT
        excelencia_identidades_privado_piloto
        .resolver_identidade($1::text,$2::uuid)
        AS usuario
    `, [EMISSOR, authUsuarioId.toLowerCase()]);

    if (resultado.rows.length !== 1) {
      throw new Error("Resultado ambiguo.");
    }

    const usuarioId = resultado.rows[0].usuario;

    if (
      usuarioId !== null &&
      (
        typeof usuarioId !== "string" ||
        !UUID.test(usuarioId)
      )
    ) {
      throw new Error("Identidade operacional invalida.");
    }

    await c.query("ROLLBACK");

    return usuarioId;

  } catch {

    throw new Error("Falha na resolucao de identidade piloto.");

  } finally {

    if (conectado) {
      await c.query("ROLLBACK").catch(() => {});
    }

    await c.end().catch(() => {});
  }
}


async function resolverIdentidadePiloto(entrada) {

  return limitarConcorrenciaPiloto(

    "identidade",

    () => resolverIdentidadePilotoInterna(entrada)

  );

}

module.exports = {
  resolverIdentidadePiloto,
};
