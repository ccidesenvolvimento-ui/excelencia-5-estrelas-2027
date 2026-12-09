"use strict";

const {
  validarContextoClassificacao
} = require("./validar-contexto-classificacao-piloto.cjs");

/*
 * Confirmacao de classificacao inicial.
 *
 * Persistencia exclusiva do laboratorio piloto.
 * Exige sessao Auth e flag dedicada.
 * Nao expor diretamente por HTTP nesta etapa.
 * Resultado desconhecido exige conciliacao.
 */

const {
  configurarRh0034
} = require("./gateway-confirmacao-piloto.cjs");

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const BANCO = "excelencia5_piloto";

const LOGIN =
  "excelencia_rh0034_login_piloto";

const PAPEL =
  "excelencia_rh0034_confirmador_piloto";

function prepararClassificacao(entrada) {

  if (
    !entrada ||
    typeof entrada !== "object" ||
    Array.isArray(entrada)
  ) {
    throw new Error("Entrada invalida.");
  }

  const campos = [
    "colaboradorId",
    "decisao",
    "motivo"
  ];

  if (
    Object.keys(entrada).some(
      chave => !campos.includes(chave)
    )
  ) {
    throw new Error("Campo nao permitido.");
  }

  const {
    colaboradorId,
    decisao,
    motivo
  } = entrada;

  if (
    typeof colaboradorId !== "string" ||
    !UUID.test(colaboradorId)
  ) {
    throw new Error("Colaborador invalido.");
  }

  if (
    !decisao ||
    typeof decisao !== "object" ||
    Array.isArray(decisao) ||
    Object.keys(decisao).some(
      chave => !["tipo", "categoriaId"]
        .includes(chave)
    ) ||
    !["automatica", "manual", "nao_participa"]
      .includes(decisao.tipo)
  ) {
    throw new Error("Decisao invalida.");
  }

  if (decisao.tipo === "nao_participa") {

    if (decisao.categoriaId !== null) {
      throw new Error(
        "Nao participante deve permanecer sem categoria."
      );
    }

  } else {

    if (
      !Number.isInteger(decisao.categoriaId) ||
      decisao.categoriaId < 1 ||
      decisao.categoriaId > 8
    ) {
      throw new Error("Categoria invalida.");
    }

  }

  if (
    typeof motivo !== "string" ||
    motivo.includes("\0") ||
    motivo.trim().length < 10 ||
    motivo.trim().length > 500
  ) {
    throw new Error("Justificativa invalida.");
  }

  return Object.freeze({
    colaboradorId: colaboradorId.toLowerCase(),
    tipo: decisao.tipo,
    categoriaId: decisao.categoriaId,
    motivo: motivo.trim()
  });

}

function validarSessao(sessao) {

  if (
    !sessao ||
    typeof sessao.usuarioId !== "string" ||
    !UUID.test(sessao.usuarioId) ||
    typeof sessao.authUsuarioId !== "string" ||
    !UUID.test(sessao.authUsuarioId) ||
    typeof sessao.sessaoId !== "string" ||
    !UUID.test(sessao.sessaoId) ||
    !Number.isSafeInteger(sessao.expiraEm) ||
    sessao.expiraEm <= Date.now()
  ) {
    throw new Error("Sessao invalida ou expirada.");
  }

  return sessao.usuarioId.toLowerCase();

}

function validarResultado(resultado, parametros) {

  if (
    !resultado ||
    resultado.colaboradorId !==
      parametros.colaboradorId ||
    typeof resultado.historicoId !== "string" ||
    !UUID.test(resultado.historicoId) ||
    resultado.categoriaId !==
      parametros.categoriaId ||
    resultado.status !== parametros.tipo ||
    resultado.gravacaoTransacionalExecutada !== true
  ) {
    throw new Error(
      "Resultado transacional inconsistente."
    );
  }

}

async function confirmarClassificacaoInicialPiloto({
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
    throw new Error("Autenticacao obrigatoria.");
  }

  if (
    env.EXCELENCIA_RH0034_CLASSIFICACAO_PERSISTENCIA_LAB
      !== "true"
  ) {
    throw new Error(
      "Persistencia de classificacao nao autorizada."
    );
  }

  if (
    !entrada ||
    typeof entrada !== "object" ||
    Array.isArray(entrada)
  ) {
    throw new Error("Operacao de classificacao invalida.");
  }

  const { operacaoId, ...decisaoClassificacao } = entrada;

  if (
    typeof operacaoId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
      operacaoId
    )
  ) {
    throw new Error("Identificador de operacao invalido.");
  }

  const parametros =
    prepararClassificacao(decisaoClassificacao);

  const config = configurarRh0034(env);

  const {
    obterSessaoAuthPiloto
  } = require(
    "../importacoes/sessao-auth-piloto.cjs"
  );

  const sessao = await obterSessaoAuthPiloto({
    env,
    accessToken
  });

  const usuarioId = validarSessao(sessao);

  const contexto =
    validarContextoClassificacao({
      contextoVerificado,
      usuarioId,
      parametros: { ...parametros, operacaoId },
      finalidade: "confirmacao"
    });

  const { Client } = require("pg");

  const cliente = new Client({
    ...config,
    application_name:
      "excelencia2027-classificacao-persistente"
  });

  let transacao = false;
  let commitIniciado = false;
  const referenciaConciliacao = Object.freeze({
    colaboradorId: parametros.colaboradorId,
    operacaoId,
    historicoId: operacaoId
  });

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
      await cliente.query(
        `SELECT pg_catalog.current_setting(
          'request.jwt.claim.sub', true
        ) AS usuario`
      );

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
      parametros: { ...parametros, operacaoId },
      finalidade: "confirmacao"
    });

    const consulta = await cliente.query(`
      SELECT
        excelencia_rh0034_privado_piloto
        .confirmar_classificacao_vinculada(
          $1::uuid,
          $2::text,
          $3::smallint,
          $4::text,
          $5::uuid,
          $6::uuid
        ) AS resultado
    `, [
      parametros.colaboradorId,
      parametros.tipo,
      parametros.categoriaId,
      parametros.motivo,
      operacaoId,
      contexto.filialId
    ]);

    if (consulta.rows.length !== 1) {
      throw new Error(
        "Resposta transacional invalida."
      );
    }

    validarResultado(
      consulta.rows[0].resultado,
      parametros
    );

    validarSessao(sessao);

    const resultado =
      consulta.rows[0].resultado;

    if (
      resultado.historicoId !== operacaoId ||
      resultado.operacaoId !== operacaoId
    ) {
      throw new Error(
        "Identificador transacional divergente."
      );
    }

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
      estado: "confirmada",
      confirmacaoComprovada: true,
      colaboradorId: parametros.colaboradorId,
      historicoId: resultado.historicoId,
      operacaoId,
      categoriaId: parametros.categoriaId,
      status: parametros.tipo,
      competenciaInicio: "2027-01-01",
      gravacaoExecutada: true,
      reenvioAutomaticoPermitido: false,
      podeConfirmar: false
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
        ? "Resultado da classificacao desconhecido."
        : "Confirmacao de classificacao recusada."
    );

    falha.resultadoDesconhecido =
      commitIniciado;

    falha.reenvioAutomaticoPermitido =
      false;

    if (referenciaConciliacao) {
      falha.referenciaConciliacao =
        referenciaConciliacao;
    }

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
  prepararClassificacao,
  validarSessao,
  validarResultado,
  confirmarClassificacaoInicialPiloto
};
