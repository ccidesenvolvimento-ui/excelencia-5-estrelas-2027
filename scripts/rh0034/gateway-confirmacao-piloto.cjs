"use strict";

// Exclusivo para codigo confiavel do servidor.
// Candidato em homologacao: somente ROLLBACK.
// Nao conectar diretamente a uma rota HTTP.

const { isIPv4 } = require("node:net");
const { createHash } = require("node:crypto");

const BANCO = "excelencia5_piloto";

const LOGIN =
  "excelencia_rh0034_login_piloto";

const PAPEL =
  "excelencia_rh0034_confirmador_piloto";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function configurarRh0034(env) {

  if (
    !env ||
    env.EXCELENCIA_NOTAS_AMBIENTE !== "piloto" ||
    env.EXCELENCIA_NOTAS_PILOTO_ENABLED !== "true" ||
    env.EXCELENCIA_AUTH_GUARD_ENABLED !== "true" ||
    env.EXCELENCIA_RH0034_HTTP_PILOTO_ENABLED !== "true" ||
    env.EXCELENCIA_RH0034_HOMOLOGACAO_SQL !== "true" ||
    env.EXCELENCIA_RH0034_CONFIRMACAO_ENABLED !== "false" ||
    env.CI ||
    env.GITHUB_ACTIONS ||
    env.GITHUB_RUN_ID ||
    env.EXCELENCIA_NOTAS_TESTE_FICTICIO ||
    env.SUPABASE_URL ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    env.SUPABASE_PROJECT_REF ||
    env.DATABASE_URL ||
    env.NODE_TLS_REJECT_UNAUTHORIZED === "0"
  ) {

    throw new Error(
      "Ambiente RH0034 nao autorizado."
    );

  }

  const host = env.EXCELENCIA_PILOTO_PG_HOST;
  const ip = env.EXCELENCIA_PILOTO_PG_IP;
  const ca = env.EXCELENCIA_PILOTO_PG_CA;

  const password =
    env.EXCELENCIA_PILOTO_PG_RH0034_PASSWORD;

  if (
    host !== "postgres.piloto.example" ||
    !isIPv4(ip || "") ||
    env.EXCELENCIA_PILOTO_PG_DATABASE !== BANCO ||
    env.EXCELENCIA_PILOTO_PG_PORT !== "5432" ||
    typeof ca !== "string" ||
    !ca.includes("-----BEGIN CERTIFICATE-----") ||
    ca.includes("PRIVATE KEY") ||
    typeof password !== "string" ||
    !/^[a-f0-9]{64}$/.test(password) ||
    password ===
      env.EXCELENCIA_PILOTO_PG_PREPARADOR_PASSWORD ||
    password ===
      env.EXCELENCIA_PILOTO_PG_CONFIRMADOR_PASSWORD ||
    password ===
      env.EXCELENCIA_PILOTO_PG_LEITOR_PASSWORD
  ) {

    throw new Error(
      "Configuracao RH0034 invalida."
    );

  }

  return {
    host: ip,
    port: 5432,
    database: BANCO,
    user: LOGIN,
    password,

    ssl: {
      rejectUnauthorized: true,
      servername: host,
      ca,
      minVersion: "TLSv1.2"
    },

    connectionTimeoutMillis: 5000,
    statement_timeout: 15000,
    lock_timeout: 5000,
    idle_in_transaction_session_timeout: 15000,

    application_name:
      "excelencia2027-rh0034-homologacao"
  };

}

function prepararParametros({
  usuarioId,
  buffer,
  registros
}) {

  if (
    typeof usuarioId !== "string" ||
    !UUID.test(usuarioId) ||
    !Buffer.isBuffer(buffer) ||
    buffer.length === 0 ||
    buffer.length > 20 * 1024 * 1024 ||
    !Array.isArray(registros) ||
    registros.length === 0 ||
    registros.length > 10000
  ) {

    throw new Error(
      "Parametros RH0034 invalidos."
    );

  }

  const vistos = new Set();

  const lote = registros.map(registro => {

    if (
      !registro ||
      typeof registro !== "object" ||
      Array.isArray(registro)
    ) {

      throw new Error(
        "Registro RH0034 invalido."
      );

    }

    const normalizar = (
      campo,
      obrigatorio = false
    ) => {

      const valor = registro[campo];

      if (
        valor != null &&
        typeof valor !== "string"
      ) {

        throw new Error(
          "Campo RH0034 invalido."
        );

      }

      const texto = (valor ?? "").trim();

      if (
        texto.length > 200 ||
        texto.includes("\u0000") ||
        (obrigatorio && !texto)
      ) {

        throw new Error(
          "Campo RH0034 invalido."
        );

      }

      return texto;

    };

    const linha = {
      coligada: normalizar("coligada", true),
      filial: normalizar("filial", true),
      chapa: normalizar("chapa", true),
      nome: normalizar("nome", true),
      funcao: normalizar("funcao"),
      cargo: normalizar("cargo"),
      secao: normalizar("secao"),
      situacao: normalizar("situacao")
    };

    const chave = JSON.stringify([
      linha.coligada,
      linha.chapa
    ]);

    if (vistos.has(chave)) {

      throw new Error(
        "Matricula duplicada no lote RH0034."
      );

    }

    vistos.add(chave);

    return linha;

  });

  return {
    usuarioId: usuarioId.toLowerCase(),
    registros: lote,

    arquivoNome: "RH0034.xlsx",

    sha256: createHash("sha256")
      .update(buffer)
      .digest("hex"),

    quantidade: lote.length
  };

}

async function homologarConfirmacaoRh0034({
  env = process.env,
  usuarioId,
  buffer,
  registros
} = {}) {

  const config = configurarRh0034(env);

  const parametros = prepararParametros({
    usuarioId,
    buffer,
    registros
  });

  const { Client } = require("pg");

  const cliente = new Client(config);

  let transacao = false;
  let fase = "conexao";

  try {

    await cliente.connect();

    const identidade = await cliente.query(`
      SELECT
        current_database() AS banco,
        current_user::text AS papel,
        session_user::text AS login,

        current_setting(
          'transaction_read_only'
        ) AS leitura,

        (
          SELECT ssl
          FROM pg_stat_ssl
          WHERE pid = pg_backend_pid()
        ) AS tls
    `);

    const sessao = identidade.rows[0];

    if (
      identidade.rows.length !== 1 ||
      sessao.banco !== BANCO ||
      sessao.login !== LOGIN ||
      sessao.papel !== LOGIN ||
      sessao.leitura !== "on" ||
      sessao.tls !== true
    ) {

      throw new Error(
        "Identidade PostgreSQL inconsistente."
      );

    }

    fase = "transacao";

    const inicio = await cliente.query(
      "BEGIN READ WRITE"
    );

    transacao = true;

    if (inicio.command !== "BEGIN") {

      throw new Error(
        "Inicio transacional inconsistente."
      );

    }

    await cliente.query(
      "SET LOCAL ROLE " + PAPEL
    );

    const papel = await cliente.query(`
      SELECT
        current_user::text AS papel,
        session_user::text AS login,
        current_setting(
          'transaction_read_only'
        ) AS leitura
    `);

    if (
      papel.rows.length !== 1 ||
      papel.rows[0].papel !== PAPEL ||
      papel.rows[0].login !== LOGIN ||
      papel.rows[0].leitura !== "off"
    ) {

      throw new Error(
        "Papel transacional inconsistente."
      );

    }

    const identidadeOperacional =
      await cliente.query(
        `SELECT set_config(
          $1,$2,true
        ) AS usuario`,
        [
          "request.jwt.claim.sub",
          parametros.usuarioId
        ]
      );

    if (
      identidadeOperacional.rows.length !== 1 ||
      identidadeOperacional.rows[0].usuario !==
        parametros.usuarioId
    ) {

      throw new Error(
        "Identidade operacional inconsistente."
      );

    }

    fase = "confirmacao";

    const resposta = await cliente.query(
      `SELECT
        excelencia_rh0034_privado_piloto
          .confirmar_importacao_interna(
            $1::jsonb,
            $2::text,
            $3::text
          ) AS resultado`,
      [
        JSON.stringify(parametros.registros),
        parametros.arquivoNome,
        parametros.sha256
      ]
    );

    const r = resposta.rows[0]?.resultado;

    if (
      resposta.rows.length !== 1 ||
      !r ||
      r.gravacaoExecutada !== true ||
      typeof r.importacaoId !== "string" ||
      !UUID.test(r.importacaoId) ||
      ![
        r.inseridos,
        r.atualizados,
        r.inalterados
      ].every(
        n => Number.isSafeInteger(n) && n >= 0
      ) ||
      r.inseridos +
        r.atualizados +
        r.inalterados !== parametros.quantidade
    ) {

      throw new Error(
        "Resultado RH0034 inconsistente."
      );

    }

    fase = "rollback";

    const rollback =
      await cliente.query("ROLLBACK");

    if (rollback.command !== "ROLLBACK") {

      throw new Error(
        "Rollback RH0034 inconsistente."
      );

    }

    transacao = false;

    return Object.freeze({
      homologacao: true,
      inseridos: r.inseridos,
      atualizados: r.atualizados,
      inalterados: r.inalterados,
      rollbackConfirmado: true,
      gravacaoExecutada: false,
      podeConfirmar: false
    });

  } catch (erro) {

    if (transacao) {

      try {

        await cliente.query("ROLLBACK");

      } catch {
        // Conexao descartada no finally.
      }

    }

    const falha = new Error(
      "Homologacao RH0034 indisponivel."
    );

    falha.fase = fase;

    if (
      typeof erro.code === "string" &&
      /^[A-Z0-9]{5}$/.test(erro.code)
    ) {

      falha.code = erro.code;

    }

    throw falha;

  } finally {

    await cliente.end().catch(() => {});

  }

}

module.exports = {
  configurarRh0034,
  prepararParametros,
  homologarConfirmacaoRh0034
};
