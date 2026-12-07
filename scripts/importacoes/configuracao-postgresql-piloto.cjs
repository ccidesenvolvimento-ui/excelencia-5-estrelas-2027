"use strict";

const { isIP, isIPv4 } = require("node:net");

const BANCO_PILOTO = "excelencia5_piloto";

const PAPEIS = Object.freeze({
  preparacao: "excelencia_preparador_login_piloto",
  confirmacao: "excelencia_confirmador_login_piloto",
});

function exigirConfiguracaoPiloto(env, finalidade) {

  const falha = () => {
    throw new Error(
      "Configuracao PostgreSQL piloto indisponivel."
    );
  };

  if (
    !env ||
    typeof env !== "object" ||
    !Object.hasOwn(PAPEIS, finalidade)
  ) {
    falha();
  }

  // Nao confundir o piloto com o CI descartavel.

  if (
    env.EXCELENCIA_NOTAS_AMBIENTE !== "piloto" ||
    env.EXCELENCIA_NOTAS_PILOTO_ENABLED !== "true" ||
    env.EXCELENCIA_AUTH_GUARD_ENABLED !== "true" ||
    env.EXCELENCIA_IMPORTACOES_NOTAS_PREPARACAO_ENABLED !== "true" ||
    env.GITHUB_ACTIONS ||
    env.CI ||
    env.GITHUB_RUN_ID ||
    env.EXCELENCIA_NOTAS_TESTE_FICTICIO ||
    env.EXCELENCIA_NOTAS_PERSISTENCIA_CI === "true" ||
    env.EXCELENCIA_NOTAS_CONFIRMACAO_CI === "true" ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    env.SUPABASE_URL ||
    env.SUPABASE_PROJECT_REF ||
    env.NODE_TLS_REJECT_UNAUTHORIZED === "0" ||
    env.DATABASE_URL
  ) {
    falha();
  }

  if (
    finalidade === "confirmacao" &&
    env.EXCELENCIA_IMPORTACOES_NOTAS_CONFIRMACAO_ENABLED !== "true"
  ) {
    falha();
  }

  const host = env.EXCELENCIA_PILOTO_PG_HOST;
  const ip = env.EXCELENCIA_PILOTO_PG_IP;
  const ca = env.EXCELENCIA_PILOTO_PG_CA;

  const banco = env.EXCELENCIA_PILOTO_PG_DATABASE;

  const preparador =
    env.EXCELENCIA_PILOTO_PG_PREPARADOR_PASSWORD;

  const confirmador =
    env.EXCELENCIA_PILOTO_PG_CONFIRMADOR_PASSWORD;

  // Somente destino explicito.
  // Nenhuma URL de conexao ou fallback generico.

  if (
    host !== "postgres.piloto.example" ||
    !isIPv4(ip || "") ||
    typeof ca !== "string" ||
    !ca.includes("-----BEGIN CERTIFICATE-----") ||
    ca.includes("PRIVATE KEY") ||
    typeof host !== "string" ||
    host.length > 253 ||
    host !== host.toLowerCase() ||
    host !== host.trim() ||
    isIP(host) !== 0 ||
    !host.includes(".") ||
    !host.split(".").every(
      parte =>
        /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(parte)
    ) ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    banco !== BANCO_PILOTO ||
    env.EXCELENCIA_PILOTO_PG_PORT !== "5432"
  ) {
    falha();
  }

  // Senhas dedicadas, geradas aleatoriamente.
  // Nunca aceitar a mesma senha para os dois papeis.

  if (
    typeof preparador !== "string" ||
    typeof confirmador !== "string" ||
    !/^[a-f0-9]{64}$/.test(preparador) ||
    !/^[a-f0-9]{64}$/.test(confirmador) ||
    preparador === confirmador
  ) {
    falha();
  }

  const password =
    finalidade === "preparacao"
      ? preparador
      : confirmador;

  return Object.freeze({
    host: ip,
    port: 5432,
    database: BANCO_PILOTO,
    user: PAPEIS[finalidade],
    password,

    ssl: Object.freeze({
      rejectUnauthorized: true,
      servername: host,
      ca,
      minVersion: "TLSv1.2",
    }),

    max: 1,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 5000,
    statement_timeout: 15000,
    lock_timeout: 5000,
    idle_in_transaction_session_timeout: 15000,
    application_name:
      "excelencia2027-notas-piloto-" + finalidade,
  });
}

module.exports = {
  exigirConfiguracaoPiloto,
};
