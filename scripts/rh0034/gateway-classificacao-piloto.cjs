"use strict";

/*
 * Gateway candidato para homologacao.
 *
 * Identidade obtida da sessao Auth.
 * Conexao dedicada e restrita.
 * Somente rollback nesta versao.
 *
 * Nao deve ser exposto diretamente via HTTP.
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

async function homologarClassificacaoInicial({
  accessToken,
  entrada,
  env = process.env
} = {}) {

  if (
    typeof accessToken !== "string" ||
    accessToken.length === 0 ||
    accessToken.length > 16384
  ) {
    throw new Error("Autenticacao obrigatoria.");
  }

  const parametros =
    prepararClassificacao(entrada);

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

  const { Client } = require("pg");

  const cliente = new Client({
    ...config,
    application_name:
      "excelencia2027-classificacao-homologacao"
  });

  let transacao = false;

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

    const consulta = await cliente.query(`
      SELECT
        excelencia_rh0034_privado_piloto
        .classificar_inicial_candidata(
          $1::uuid,
          $2::text,
          $3::smallint,
          $4::text
        ) AS resultado
    `, [
      parametros.colaboradorId,
      parametros.tipo,
      parametros.categoriaId,
      parametros.motivo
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

    const rollback =
      await cliente.query("ROLLBACK");

    if (rollback.command !== "ROLLBACK") {
      throw new Error(
        "Rollback inconsistente."
      );
    }

    transacao = false;

    return Object.freeze({
      estado: "homologado_sem_persistencia",
      colaboradorId: parametros.colaboradorId,
      categoriaId: parametros.categoriaId,
      status: parametros.tipo,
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
      "Homologacao de classificacao indisponivel."
    );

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
  homologarClassificacaoInicial
};
