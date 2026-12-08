"use strict";

const {
  configurarRh0034
} = require("./gateway-confirmacao-piloto.cjs");

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function conciliarRh0034Piloto({
  contexto,
  preparacaoId,
  arquivoSha256,
  env = process.env
} = {}) {

  if (
    !contexto ||
    contexto.administrador !== true ||
    typeof contexto.usuarioId !== "string" ||
    !UUID.test(contexto.usuarioId) ||
    !Array.isArray(contexto.permissoes) ||
    !contexto.permissoes.includes("RH0034:Visualizar") ||
    !Array.isArray(contexto.filiais) ||
    contexto.filiais.length === 0 ||
    !contexto.filiais.every(
      id => typeof id === "string" && UUID.test(id)
    ) ||
    typeof preparacaoId !== "string" ||
    !/^[a-f0-9]{32}$/.test(preparacaoId) ||
    typeof arquivoSha256 !== "string" ||
    !/^[a-f0-9]{64}$/.test(arquivoSha256)
  ) {

    throw new Error(
      "Consulta RH0034 invalida."
    );

  }

  const usuarioId =
    contexto.usuarioId.toLowerCase();

  const { Client } = require("pg");

  const cliente = new Client({

    ...configurarRh0034(env),

    application_name:
      "excelencia2027-rh0034-conciliacao"

  });

  try {

    await cliente.connect();

    const identidade = (
      await cliente.query(`
        SELECT
          current_database() AS banco,
          session_user::text AS login,
          current_user::text AS papel,
          current_setting(
            'transaction_read_only'
          ) AS leitura,
          (
            SELECT ssl
            FROM pg_stat_ssl
            WHERE pid = pg_backend_pid()
          ) AS tls
      `)
    ).rows[0];

    if (
      !identidade ||
      identidade.banco !== "excelencia5_piloto" ||
      identidade.login !==
        "excelencia_rh0034_login_piloto" ||
      identidade.papel !== identidade.login ||
      identidade.leitura !== "on" ||
      identidade.tls !== true
    ) {

      throw new Error(
        "Sessao de conciliacao inconsistente."
      );

    }

    await cliente.query("BEGIN READ ONLY");

    await cliente.query(
      "SET LOCAL ROLE excelencia_rh0034_confirmador_piloto"
    );

    await cliente.query(
      "SELECT set_config($1,$2,true)",
      ["request.jwt.claim.sub", usuarioId]
    );

    const resposta =
      await cliente.query(

        `SELECT
          excelencia_rh0034_privado_piloto
            .conciliar_confirmacao(
              $1::text,
              $2::text
            ) AS resultado`,

        [
          preparacaoId,
          arquivoSha256
        ]

      );

    const r = resposta.rows[0]?.resultado;

    if (
      resposta.rows.length !== 1 ||
      !r ||
      r.reenvioAutomaticoPermitido !== false
    ) {

      throw new Error(
        "Resultado de conciliacao invalido."
      );

    }

    if (r.estado === "confirmada") {

      if (
        r.confirmacaoComprovada !== true ||
        r.preparacaoId !== preparacaoId ||
        r.arquivoSha256 !== arquivoSha256 ||
        typeof r.importacaoId !== "string" ||
        !UUID.test(r.importacaoId) ||
        ![
          r.quantidade,
          r.inseridos,
          r.atualizados,
          r.inalterados
        ].every(
          n => Number.isSafeInteger(n) && n >= 0
        ) ||
        r.quantidade <= 0 ||
        r.quantidade !==
          r.inseridos +
          r.atualizados +
          r.inalterados
      ) {

        throw new Error(
          "Confirmacao localizada inconsistente."
        );

      }

    } else if (
      r.estado !== "nao_localizada" ||
      r.confirmacaoComprovada !== false
    ) {

      throw new Error(
        "Estado de conciliacao desconhecido."
      );

    }

    const fim =
      await cliente.query("ROLLBACK");

    if (fim.command !== "ROLLBACK") {

      throw new Error(
        "Encerramento da consulta inconsistente."
      );

    }

    return Object.freeze(r);

  } catch (erro) {

    const falha = new Error(
      "Conciliacao RH0034 indisponivel."
    );

    if (
      typeof erro.code === "string" &&
      /^[A-Z0-9]{5}$/.test(erro.code)
    ) {

      falha.code = erro.code;

    }

    falha.reenvioAutomaticoPermitido = false;

    throw falha;

  } finally {

    await cliente.end().catch(() => {});

  }

}

module.exports = {

  conciliarRh0034Piloto

};
