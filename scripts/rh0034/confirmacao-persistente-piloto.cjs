"use strict";

// Homologacao exclusiva do PostgreSQL piloto.
// Nao conectar diretamente a uma rota HTTP.
// Persistencia controlada somente no laboratorio.
// Nao habilitar via HTTP nesta etapa.

const {
  configurarRh0034,
  prepararParametros
} = require("./gateway-confirmacao-piloto.cjs");

const {
  verificarPreparacaoCadastralRh0034
} = require("./preparacao-cadastral-piloto.cjs");

const {
  processarXlsxRh0034
} = require("./processar-xlsx.cjs");

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LOGIN =
  "excelencia_rh0034_login_piloto";

const PAPEL =
  "excelencia_rh0034_confirmador_piloto";

function copiarContexto(contexto) {

  if (
    !contexto ||
    contexto.administrador !== true ||
    typeof contexto.usuarioId !== "string" ||
    !UUID.test(contexto.usuarioId) ||
    !Array.isArray(contexto.permissoes) ||
    !contexto.permissoes.includes("RH0034:Visualizar") ||
    !Array.isArray(contexto.filiais) ||
    contexto.filiais.length === 0 ||
    contexto.filiais.length > 10000 ||
    !contexto.filiais.every(
      id => typeof id === "string" &&
        UUID.test(id)
    )
  ) {

    throw new Error(
      "Contexto atomico RH0034 invalido."
    );

  }

  const filiais =
    contexto.filiais.map(
      id => id.toLowerCase()
    ).sort();

  if (
    new Set(filiais).size !== filiais.length
  ) {

    throw new Error(
      "Escopo atomico RH0034 duplicado."
    );

  }

  return {

    usuarioId: contexto.usuarioId.toLowerCase(),

    administrador: true,

    permissoes: [...contexto.permissoes],

    filiais

  };

}

async function confirmarRh0034PersistentePiloto({
  contexto,
  buffer,
  comprovante,
  chave,
  env = process.env
} = {}) {

  if (
    env.EXCELENCIA_RH0034_PERSISTENCIA_LAB !== "true"
  ) {

    throw new Error(
      "Persistencia RH0034 nao autorizada."
    );

  }

  const config = configurarRh0034(env);

  const identidade =
    copiarContexto(contexto);

  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length < 4 ||
    buffer.length > 15 * 1024 * 1024 ||
    buffer.subarray(0,4).toString("hex") !==
      "504b0304" ||
    typeof comprovante !== "string" ||
    comprovante.length === 0 ||
    comprovante.length > 4096 ||
    typeof chave !== "string" ||
    !/^[a-f0-9]{64}$/.test(chave)
  ) {

    throw new Error(
      "Entrada atomica RH0034 invalida."
    );

  }

  const arquivo = Buffer.from(buffer);

  // Reconstruir antes dos bloqueios para
  // reduzir a duracao da transacao.

  const resultado =
    await processarXlsxRh0034(arquivo);

  if (
    !resultado ||
    resultado.linhasComErro !== 0 ||
    resultado.colaboradoresComDivergencia !== 0 ||
    !Number.isSafeInteger(resultado.linhasValidas) ||
    resultado.linhasValidas <= 0 ||
    !Array.isArray(resultado.registros) ||
    resultado.registros.length !==
      resultado.linhasValidas
  ) {

    throw new Error(
      "Registros RH0034 invalidos."
    );

  }

  const parametros = prepararParametros({

    usuarioId: identidade.usuarioId,

    buffer: arquivo,

    registros: resultado.registros

  });

  const { createHash } =
    require("node:crypto");

  const registrosSha256 =
    createHash("sha256")
      .update(
        JSON.stringify(parametros.registros)
      )
      .digest("hex");

  const { Client } = require("pg");

  const cliente = new Client({

    ...config,

    application_name:
      "excelencia2027-rh0034-atomico"

  });

  let transacao = false;
  let fase = "conexao";

  let commitIniciado = false;

  let referenciaConciliacao = null;

  try {

    await cliente.connect();

    const sessao = (
      await cliente.query(`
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
      `)
    ).rows[0];

    if (
      !sessao ||
      sessao.banco !== "excelencia5_piloto" ||
      sessao.login !== LOGIN ||
      sessao.papel !== LOGIN ||
      sessao.leitura !== "on" ||
      sessao.tls !== true
    ) {

      throw new Error(
        "Sessao atomica inconsistente."
      );

    }

    fase = "transacao";

    await cliente.query(
      "BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE"
    );

    transacao = true;

    await cliente.query(
      "SET LOCAL ROLE " + PAPEL
    );

    await cliente.query(
      "SET LOCAL lock_timeout = '3s'"
    );

    await cliente.query(
      "SET LOCAL idle_in_transaction_session_timeout = '15s'"
    );

    await cliente.query(
      "SELECT set_config($1,$2,true)",
      [
        "request.jwt.claim.sub",
        identidade.usuarioId
      ]
    );

    fase = "bloqueio";

    const bloqueio =
      await cliente.query(
        `SELECT
          excelencia_rh0034_privado_piloto
            .bloquear_estado_cadastral(
              $1::uuid[]
            ) AS bloqueado`,
        [identidade.filiais]
      );

    if (
      bloqueio.rows.length !== 1 ||
      bloqueio.rows[0].bloqueado !== true
    ) {

      throw new Error(
        "Bloqueio cadastral nao confirmado."
      );

    }

    fase = "revalidacao";

    // A leitura autorizada utiliza outra conexao.
    // As tabelas permanecem protegidas pela
    // transacao de escrita enquanto ela consulta.

    const vinculo =
      await verificarPreparacaoCadastralRh0034({

        contexto: identidade,

        buffer: arquivo,

        comprovante,

        chave,

        env

      });

    if (
      vinculo.vinculoVerificado !== true ||
      vinculo.arquivoSha256 !== parametros.sha256 ||
      vinculo.registrosSha256 !== registrosSha256 ||
      vinculo.quantidade !== parametros.quantidade ||
      vinculo.podeConfirmar !== false ||
      vinculo.gravacaoExecutada !== false ||
      !Number.isSafeInteger(vinculo.expiraEm) ||
      Date.now() >= vinculo.expiraEm
    ) {

      throw new Error(
        "Preparacao atomica invalida ou expirada."
      );

    }

    referenciaConciliacao = {

      preparacaoId: vinculo.preparacaoId,

      arquivoSha256: vinculo.arquivoSha256

    };

    fase = "confirmacao";

    // Nenhum await entre a verificacao
    // temporal final e o envio da consulta.

    if (Date.now() >= vinculo.expiraEm) {

      throw new Error(
        "Preparacao RH0034 expirada."
      );

    }

    const resposta =
      await cliente.query(
        `SELECT
          excelencia_rh0034_privado_piloto
            .confirmar_com_registro(
              $1::text,
              $2::uuid[],
              $3::text,
              $4::text,
              $5::text,
              $6::bigint,
              $7::jsonb,
              $8::integer,
              $9::integer,
              $10::integer
            ) AS resultado`,
        [

          vinculo.preparacaoId,

          identidade.filiais,

          parametros.sha256,

          registrosSha256,

          vinculo.estadoSha256,

          vinculo.expiraEm,

          JSON.stringify(parametros.registros),

          vinculo.comparacao.inclusoesPotenciais,

          vinculo.comparacao.atualizacoes,

          vinculo.comparacao.semAlteracoes

        ]
      );

    const r = resposta.rows[0]?.resultado;

    if (
      resposta.rows.length !== 1 ||
      !r ||
      r.gravacaoExecutada !== true ||
      r.registroConciliacaoCriado !== true ||
      r.preparacaoId !== vinculo.preparacaoId ||
      typeof r.importacaoId !== "string" ||
      !UUID.test(r.importacaoId) ||
      ![
        r.inseridos,
        r.atualizados,
        r.inalterados
      ].every(
        n => Number.isSafeInteger(n) && n >= 0
      ) ||
      r.inseridos !==
        vinculo.comparacao.inclusoesPotenciais ||
      r.atualizados !==
        vinculo.comparacao.atualizacoes ||
      r.inalterados !==
        vinculo.comparacao.semAlteracoes ||
      r.inseridos +
        r.atualizados +
        r.inalterados !== parametros.quantidade ||
      Date.now() >= vinculo.expiraEm
    ) {

      throw new Error(
        "Resultado atomico RH0034 divergente."
      );

    }

    fase = "commit";

    if (Date.now() >= vinculo.expiraEm) {

      throw new Error(
        "Preparacao expirada antes da gravacao."
      );

    }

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

      ambiente: "piloto",

      estado: "confirmada",

      confirmacaoComprovada: true,

      importacaoId: r.importacaoId,

      bloqueioVerificado: true,

      vinculoVerificado: true,

      comparacaoRevalidada: true,

      preparacaoId: vinculo.preparacaoId,

      arquivoSha256: vinculo.arquivoSha256,

      quantidade: vinculo.quantidade,

      inseridos: r.inseridos,

      atualizados: r.atualizados,

      inalterados: r.inalterados,

      gravacaoExecutada: true,

      reenvioAutomaticoPermitido: false,

      podeConfirmar: false

    });

  } catch (erro) {

    if (transacao && !commitIniciado) {

      try {

        await cliente.query("ROLLBACK");

      } catch {}

    }

    const falha = new Error(
      commitIniciado
        ? "Resultado RH0034 desconhecido."
        : "Confirmacao RH0034 recusada."
    );

    falha.fase = fase;

    falha.resultadoDesconhecido = commitIniciado;

    falha.reenvioAutomaticoPermitido = false;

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

  confirmarRh0034PersistentePiloto

};
