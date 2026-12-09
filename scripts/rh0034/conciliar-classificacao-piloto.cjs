"use strict";

const {
  validarContextoClassificacao
} = require("./validar-contexto-classificacao-piloto.cjs");

const {
  configurarRh0034
} = require(
  "./gateway-confirmacao-piloto.cjs"
);

const {
  validarSessao
} = require(
  "./gateway-classificacao-piloto.cjs"
);

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function prepararConciliacao(entrada) {

  if (
    !entrada ||
    typeof entrada !== "object" ||
    Array.isArray(entrada)
  ) {
    throw new Error(
      "Parametros de conciliacao invalidos."
    );
  }

  const chaves = Object.keys(entrada);

  if (
    chaves.length !== 2 ||
    !chaves.includes("colaboradorId") ||
    !chaves.includes("operacaoId") ||
    typeof entrada.colaboradorId !== "string" ||
    typeof entrada.operacaoId !== "string" ||
    !UUID.test(entrada.colaboradorId) ||
    !UUID_V4.test(entrada.operacaoId)
  ) {
    throw new Error(
      "Parametros de conciliacao invalidos."
    );
  }

  return Object.freeze({
    colaboradorId: entrada.colaboradorId,
    operacaoId: entrada.operacaoId
  });

}

function validarResultadoConciliacao(
  resultado,
  parametros
) {

  if (
    !resultado ||
    typeof resultado !== "object" ||
    Array.isArray(resultado) ||
    resultado.reenvioAutomaticoPermitido !== false
  ) {
    throw new Error(
      "Resultado de conciliacao inconsistente."
    );
  }

  if (resultado.estado === "nao_localizada") {

    if (
      resultado.confirmacaoComprovada !== false ||
      resultado.gravacaoExecutada === true ||
      Object.keys(resultado).some(chave =>
        ![
          "estado",
          "confirmacaoComprovada",
          "reenvioAutomaticoPermitido"
        ].includes(chave)
      )
    ) {
      throw new Error(
        "Resultado de conciliacao inconsistente."
      );
    }

    return Object.freeze({
      estado: "nao_localizada",
      colaboradorId: parametros.colaboradorId,
      operacaoId: parametros.operacaoId,
      confirmacaoComprovada: false,
      resultadoDesconhecido: true,
      reenvioAutomaticoPermitido: false
    });

  }

  if (
    resultado.estado !== "confirmada" ||
    resultado.confirmacaoComprovada !== true ||
    resultado.gravacaoExecutada !== true ||
    resultado.colaboradorId !==
      parametros.colaboradorId ||
    resultado.operacaoId !==
      parametros.operacaoId ||
    resultado.historicoId !==
      parametros.operacaoId ||
    resultado.competenciaInicio !==
      "2027-01-01" ||
    ![
      "automatica",
      "manual",
      "nao_participa"
    ].includes(resultado.status)
  ) {
    throw new Error(
      "Resultado de conciliacao inconsistente."
    );
  }

  if (
    resultado.status === "nao_participa"
      ? resultado.categoriaId !== null
      : (
          !Number.isInteger(
            resultado.categoriaId
          ) ||
          resultado.categoriaId < 1 ||
          resultado.categoriaId > 8
        )
  ) {
    throw new Error(
      "Categoria conciliada inconsistente."
    );
  }

  return Object.freeze({
    estado: "confirmada",
    colaboradorId: parametros.colaboradorId,
    operacaoId: parametros.operacaoId,
    historicoId: parametros.operacaoId,
    categoriaId: resultado.categoriaId,
    status: resultado.status,
    competenciaInicio: "2027-01-01",
    confirmacaoComprovada: true,
    gravacaoExecutada: true,
    resultadoDesconhecido: false,
    reenvioAutomaticoPermitido: false
  });

}

async function conciliarClassificacaoInicialPiloto({
  accessToken,
  entrada,
  contextoVerificado,
  env = process.env
} = {}) {

  if (
    typeof accessToken !== "string" ||
    accessToken.length === 0 ||
    accessToken.length > 16384
  ) {
    throw new Error(
      "Autenticacao obrigatoria."
    );
  }

  if (
    env.EXCELENCIA_RH0034_CLASSIFICACAO_PERSISTENCIA_LAB
      !== "true"
  ) {
    throw new Error(
      "Conciliacao de classificacao nao autorizada."
    );
  }

  const parametros =
    prepararConciliacao(entrada);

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

  const usuarioId = validarSessao(sessao);

  const contexto =
    validarContextoClassificacao({
      contextoVerificado,
      usuarioId,
      parametros,
      finalidade: "recuperacao"
    });

  const { Client } = require("pg");

  const cliente = new Client(config);

  let transacao = false;

  try {

    await cliente.connect();

    const inicial = await cliente.query(`
      SELECT
        current_database() AS banco,
        current_user::text AS papel,
        session_user::text AS login,
        current_setting(
          'transaction_read_only'
        ) AS leitura,
        coalesce(
          (
            SELECT ssl
            FROM pg_catalog.pg_stat_ssl
            WHERE pid = pg_backend_pid()
          ),
          false
        ) AS tls
    `);

    const conexao = inicial.rows[0];

    if (
      inicial.rows.length !== 1 ||
      conexao.banco !== "excelencia5_piloto" ||
      conexao.papel !==
        "excelencia_rh0034_login_piloto" ||
      conexao.login !==
        "excelencia_rh0034_login_piloto" ||
      conexao.leitura !== "on" ||
      conexao.tls !== true
    ) {
      throw new Error(
        "Conexao de conciliacao inconsistente."
      );
    }

    await cliente.query(
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
    );

    transacao = true;

    await cliente.query(
      "SET LOCAL ROLE excelencia_rh0034_confirmador_piloto"
    );

    await cliente.query(
      "SET LOCAL statement_timeout = '10s'"
    );

    await cliente.query(
      "SET LOCAL lock_timeout = '3s'"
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
      papel.rows[0].papel !==
        "excelencia_rh0034_confirmador_piloto" ||
      papel.rows[0].login !==
        "excelencia_rh0034_login_piloto" ||
      papel.rows[0].leitura !== "on"
    ) {
      throw new Error(
        "Papel de conciliacao inconsistente."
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

    const identidade = await cliente.query(`
      SELECT pg_catalog.current_setting(
        'request.jwt.claim.sub',
        true
      ) AS usuario
    `);

    if (
      identidade.rows.length !== 1 ||
      identidade.rows[0].usuario !== usuarioId
    ) {
      throw new Error(
        "Identidade de conciliacao inconsistente."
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
        .conciliar_classificacao_vinculada(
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
        "Consulta de conciliacao inconsistente."
      );
    }

    const resultado =
      validarResultadoConciliacao(
        consulta.rows[0].resultado,
        parametros
      );

    validarSessao(sessao);

    const rollback =
      await cliente.query("ROLLBACK");

    if (rollback.command !== "ROLLBACK") {
      throw new Error(
        "Encerramento de leitura inconsistente."
      );
    }

    transacao = false;

    return resultado;

  } catch (erro) {

    const falha = new Error(
      "Conciliacao de classificacao indisponivel."
    );

    falha.reenvioAutomaticoPermitido = false;

    if (
      typeof erro.code === "string" &&
      /^[0-9A-Z]{5}$/.test(erro.code)
    ) {
      falha.code = erro.code;
    }

    throw falha;

  } finally {

    if (transacao) {
      try {
        await cliente.query("ROLLBACK");
      } catch {}
    }

    await cliente.end();

  }

}

module.exports = {
  prepararConciliacao,
  validarResultadoConciliacao,
  conciliarClassificacaoInicialPiloto
};
