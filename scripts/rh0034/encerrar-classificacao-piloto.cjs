"use strict";

const {
  validarContextoClassificacao
} = require("./validar-contexto-classificacao-piloto.cjs");

/*
 * Encerramento administrativo de classificacao.
 *
 * Exclusivo do laboratorio piloto.
 * Nao constitui autorizacao operacional.
 * Nenhum resultado e comprovado antes do COMMIT.
 */

const {
  configurarRh0034
} = require("./gateway-confirmacao-piloto.cjs");

const {
  validarSessao
} = require("./confirmacao-classificacao-piloto.cjs");

const {
  prepararConciliacao
} = require("./conciliar-classificacao-piloto.cjs");

const BANCO = "excelencia5_piloto";

const LOGIN =
  "excelencia_rh0034_login_piloto";

const PAPEL =
  "excelencia_rh0034_confirmador_piloto";

function prepararEncerramento(entrada) {

  return prepararConciliacao(entrada);

}

function validarResultadoEncerramento(
  resultado,
  parametros
) {

  if (
    !resultado ||
    typeof resultado !== "object" ||
    Array.isArray(resultado) ||
    resultado.colaboradorId !==
      parametros.colaboradorId ||
    resultado.operacaoId !==
      parametros.operacaoId ||
    resultado.reenvioAutomaticoPermitido !== false
  ) {
    throw new Error(
      "Resultado de encerramento inconsistente."
    );
  }

  const camposComuns = [
    "estado",
    "colaboradorId",
    "operacaoId",
    "confirmacaoComprovada",
    "gravacaoExecutada",
    "reenvioAutomaticoPermitido"
  ];

  if (
    resultado.estado ===
      "encerrada_sem_confirmacao"
  ) {

    const permitidos = [
      ...camposComuns,
      "encerramentoRegistrado"
    ];

    if (
      Object.keys(resultado).some(
        chave => !permitidos.includes(chave)
      ) ||
      resultado.encerramentoRegistrado !== true ||
      resultado.confirmacaoComprovada !== false ||
      resultado.gravacaoExecutada !== false
    ) {

      throw new Error(
        "Encerramento sem comprovacao transacional."
      );

    }

    return Object.freeze({
      estado: resultado.estado,
      colaboradorId: parametros.colaboradorId,
      operacaoId: parametros.operacaoId,
      confirmacaoComprovada: false,
      encerramentoRegistrado: true,
      gravacaoExecutada: false,
      reenvioAutomaticoPermitido: false
    });

  }

  if (
    resultado.estado !== "confirmada"
  ) {

    throw new Error(
      "Estado de encerramento desconhecido."
    );

  }

  const permitidos = [
    ...camposComuns,
    "historicoId",
    "categoriaId",
    "status",
    "competenciaInicio"
  ];

  const categoriaValida =
    resultado.status === "nao_participa"
      ? resultado.categoriaId === null
      : Number.isInteger(resultado.categoriaId) &&
        resultado.categoriaId >= 1 &&
        resultado.categoriaId <= 8;

  if (
    Object.keys(resultado).some(
      chave => !permitidos.includes(chave)
    ) ||
    resultado.confirmacaoComprovada !== true ||
    resultado.gravacaoExecutada !== true ||
    resultado.historicoId !==
      parametros.operacaoId ||
    resultado.competenciaInicio !== "2027-01-01" ||
    ![
      "automatica",
      "manual",
      "nao_participa"
    ].includes(resultado.status) ||
    !categoriaValida
  ) {

    throw new Error(
      "Confirmacao anterior inconsistente."
    );

  }

  return Object.freeze({
    estado: "confirmada",
    colaboradorId: parametros.colaboradorId,
    operacaoId: parametros.operacaoId,
    historicoId: resultado.historicoId,
    categoriaId: resultado.categoriaId,
    status: resultado.status,
    competenciaInicio: "2027-01-01",
    confirmacaoComprovada: true,
    gravacaoExecutada: true,
    reenvioAutomaticoPermitido: false
  });

}

async function encerrarClassificacaoInicialPiloto({
  accessToken,
  entrada,
  contextoVerificado,
  env = process.env
} = {}) {

  if (
    env.EXCELENCIA_RH0034_CLASSIFICACAO_PERSISTENCIA_LAB
      !== "true" ||
    env.EXCELENCIA_RH0034_CLASSIFICACAO_ENCERRAMENTO_LAB
      !== "true"
  ) {

    throw new Error(
      "Encerramento de classificacao nao autorizado."
    );

  }

  if (
    typeof accessToken !== "string" ||
    accessToken.length === 0 ||
    accessToken.length > 16384
  ) {

    throw new Error(
      "Autenticacao obrigatoria."
    );

  }

  const parametros =
    prepararEncerramento(entrada);

  const config =
    configurarRh0034(env);

  const {
    obterSessaoAuthPiloto
  } = require(
    "../importacoes/sessao-auth-piloto.cjs"
  );

  const sessao =
    await obterSessaoAuthPiloto({
      env,
      accessToken
    });

  const usuarioId =
    validarSessao(sessao);

  const contexto =
    validarContextoClassificacao({
      contextoVerificado,
      usuarioId,
      parametros,
      finalidade: "recuperacao"
    });

  const { Client } = require("pg");

  const cliente = new Client({
    ...config,
    application_name:
      "excelencia2027-classificacao-encerramento"
  });

  let transacao = false;

  let commitIniciado = false;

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
          FROM pg_catalog.pg_stat_ssl
          WHERE pid = pg_backend_pid()
        ) AS tls
    `);

    const i = identidade.rows[0];

    if (
      identidade.rows.length !== 1 ||
      i.banco !== BANCO ||
      i.login !== LOGIN ||
      i.papel !== LOGIN ||
      i.leitura !== "on" ||
      i.tls !== true
    ) {

      throw new Error(
        "Identidade PostgreSQL inconsistente."
      );

    }

    const inicio = await cliente.query(
      "BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE"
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

    await cliente.query(
      "SET LOCAL lock_timeout = '3s'"
    );

    await cliente.query(
      "SET LOCAL statement_timeout = '10s'"
    );

    await cliente.query(
      "SET LOCAL idle_in_transaction_session_timeout = '15s'"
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

    await cliente.query(
      "SELECT pg_catalog.set_config($1,$2,true)",
      [
        "request.jwt.claim.sub",
        usuarioId
      ]
    );

    await cliente.query(
      "SELECT pg_catalog.set_config($1,$2,true)",
      [
        "request.jwt.claims",
        JSON.stringify({
          sub: usuarioId,
          role: "authenticated"
        })
      ]
    );

    const identidadeOperacional =
      await cliente.query(`
        SELECT pg_catalog.current_setting(
          'request.jwt.claim.sub', true
        ) AS usuario
      `);

    if (
      identidadeOperacional.rows.length !== 1 ||
      identidadeOperacional.rows[0].usuario !==
        usuarioId
    ) {

      throw new Error(
        "Identidade operacional inconsistente."
      );

    }

    validarSessao(sessao);

    validarContextoClassificacao({
      contextoVerificado,
      usuarioId,
      parametros,
      finalidade: "recuperacao"
    });

    const consulta = await cliente.query(`
      SELECT
        excelencia_rh0034_privado_piloto
        .encerrar_classificacao_vinculada(
          $1::uuid,
          $2::uuid,
          $3::uuid
        ) AS resultado
    `, [
      parametros.colaboradorId,
      parametros.operacaoId,
      contexto.filialId
    ]);

    if (consulta.rows.length !== 1) {

      throw new Error(
        "Resposta transacional invalida."
      );

    }

    const resultado =
      validarResultadoEncerramento(
        consulta.rows[0].resultado,
        parametros
      );

    validarSessao(sessao);

    commitIniciado = true;

    const confirmacao =
      await cliente.query("COMMIT");

    if (confirmacao.command !== "COMMIT") {

      throw new Error(
        "Resultado transacional desconhecido."
      );

    }

    transacao = false;

    return Object.freeze({
      ...resultado,
      resultadoDesconhecido: false,
      transacaoComprovada: true,
      reenvioAutomaticoPermitido: false
    });

  } catch (erro) {

    if (transacao && !commitIniciado) {

      try {

        await cliente.query("ROLLBACK");

      } catch {

        // Conexao descartada no finally.

      }

    }

    const falha = new Error(
      commitIniciado
        ? "Resultado do encerramento desconhecido."
        : "Encerramento nao comprovado."
    );

    falha.resultadoDesconhecido =
      commitIniciado;

    falha.transacaoComprovada =
      false;

    falha.reenvioAutomaticoPermitido =
      false;

    falha.referenciaConciliacao =
      Object.freeze({
        colaboradorId: parametros.colaboradorId,
        operacaoId: parametros.operacaoId
      });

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
  prepararEncerramento,
  validarResultadoEncerramento,
  encerrarClassificacaoInicialPiloto
};
