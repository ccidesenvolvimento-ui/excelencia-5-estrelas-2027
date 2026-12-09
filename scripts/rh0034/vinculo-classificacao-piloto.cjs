"use strict";

const {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual
} = require("node:crypto");

const {
  prepararClassificacao
} = require("./confirmacao-classificacao-piloto.cjs");

const {
  prepararConciliacao
} = require("./conciliar-classificacao-piloto.cjs");

const VERSAO = 1;

const VALIDADE_MS = 5 * 60 * 1000;

const FINALIDADE =
  "excelencia2027:rh0034:classificacao-inicial:piloto:v1";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const HEX64 = /^[a-f0-9]{64}$/;

function falhar() {

  throw new Error(
    "Comprovante de classificacao invalido ou nao autorizado."
  );

}

function normalizarUuid(valor) {

  if (
    typeof valor !== "string" ||
    !UUID.test(valor)
  ) {

    falhar();

  }

  return valor.toLowerCase();

}

function validarChave(chave) {

  if (
    typeof chave !== "string" ||
    !HEX64.test(chave)
  ) {

    falhar();

  }

  return Buffer.from(chave, "hex");

}

function validarInstante(agora) {

  if (
    !Number.isSafeInteger(agora) ||
    agora <= 0 ||
    agora > Number.MAX_SAFE_INTEGER - VALIDADE_MS
  ) {

    falhar();

  }

}

function resumoDecisao(entrada) {

  const p = prepararClassificacao(entrada);

  return createHash("sha256")
    .update(JSON.stringify([
      p.colaboradorId,
      p.tipo,
      p.categoriaId,
      p.motivo,
      "2027-01-01"
    ]))
    .digest("hex");

}

function assinar(payload, chave) {

  return createHmac(
    "sha256",
    validarChave(chave)
  )
    .update(FINALIDADE)
    .update("\0")
    .update(payload)
    .digest("hex");

}

function emitirComprovanteClassificacao({
  chave,
  usuarioId,
  filialId,
  entrada,
  agora = Date.now()
} = {}) {

  validarChave(chave);

  validarInstante(agora);

  const parametros =
    prepararClassificacao(entrada);

  const envelope = {

    versao: VERSAO,

    finalidade: FINALIDADE,

    usuarioId:
      normalizarUuid(usuarioId),

    filialId:
      normalizarUuid(filialId),

    colaboradorId:
      parametros.colaboradorId,

    operacaoId:
      randomUUID(),

    decisaoSha256:
      resumoDecisao(entrada),

    emitidoEm: agora,

    expiraEm: agora + VALIDADE_MS

  };

  const payload = Buffer.from(
    JSON.stringify(envelope),
    "utf8"
  ).toString("base64url");

  return Object.freeze({

    comprovante:
      payload + "." + assinar(payload, chave),

    colaboradorId:
      envelope.colaboradorId,

    operacaoId:
      envelope.operacaoId,

    expiraEm:
      envelope.expiraEm,

    podeGravar: false,

    gravacaoExecutada: false

  });

}

function autenticarEnvelope({
  comprovante,
  chave,
  usuarioId,
  filiais,
  referencia,
  agora
}) {

  validarChave(chave);

  validarInstante(agora);

  const ref =
    prepararConciliacao(referencia);

  if (
    typeof comprovante !== "string" ||
    comprovante.length > 2048 ||
    comprovante.length < 10
  ) {

    falhar();

  }

  const partes = comprovante.split(".");

  if (partes.length !== 2) {

    falhar();

  }

  const [payload, assinatura] = partes;

  if (
    !/^[A-Za-z0-9_-]+$/.test(payload) ||
    !HEX64.test(assinatura)
  ) {

    falhar();

  }

  const esperada = assinar(payload, chave);

  if (
    !timingSafeEqual(
      Buffer.from(assinatura, "hex"),
      Buffer.from(esperada, "hex")
    )
  ) {

    falhar();

  }

  const bytes = Buffer.from(
    payload,
    "base64url"
  );

  if (
    bytes.toString("base64url") !== payload
  ) {

    falhar();

  }

  const envelope =
    JSON.parse(bytes.toString("utf8"));

  if (
    !envelope ||
    typeof envelope !== "object" ||
    Array.isArray(envelope) ||
    Object.keys(envelope).length !== 9 ||
    envelope.versao !== VERSAO ||
    envelope.finalidade !== FINALIDADE ||
    envelope.usuarioId !==
      normalizarUuid(usuarioId) ||
    envelope.filialId !==
      normalizarUuid(envelope.filialId) ||
    envelope.colaboradorId !==
      ref.colaboradorId ||
    envelope.operacaoId !==
      ref.operacaoId ||
    !UUID_V4.test(envelope.operacaoId) ||
    !HEX64.test(envelope.decisaoSha256) ||
    !Number.isSafeInteger(envelope.emitidoEm) ||
    !Number.isSafeInteger(envelope.expiraEm) ||
    envelope.emitidoEm <= 0 ||
    envelope.expiraEm !==
      envelope.emitidoEm + VALIDADE_MS ||
    agora < envelope.emitidoEm
  ) {

    falhar();

  }

  if (
    !Array.isArray(filiais) ||
    filiais.length === 0 ||
    filiais.length > 10000
  ) {

    falhar();

  }

  const escopo =
    filiais.map(normalizarUuid);

  if (!escopo.includes(envelope.filialId)) {

    falhar();

  }

  return envelope;

}

function verificarComprovanteConfirmacao({
  comprovante,
  chave,
  usuarioId,
  filiais,
  referencia,
  entrada,
  agora = Date.now()
} = {}) {

  try {

    const envelope = autenticarEnvelope({

      comprovante,
      chave,
      usuarioId,
      filiais,
      referencia,
      agora

    });

    if (agora >= envelope.expiraEm) {

      falhar();

    }

    const parametros =
      prepararClassificacao(entrada);

    if (
      parametros.colaboradorId !==
        envelope.colaboradorId ||
      !timingSafeEqual(
        Buffer.from(
          envelope.decisaoSha256,
          "hex"
        ),
        Buffer.from(
          resumoDecisao(entrada),
          "hex"
        )
      )
    ) {

      falhar();

    }

    return Object.freeze({

      vinculoVerificado: true,

      finalidadeVerificada: "confirmacao",

      colaboradorId:
        envelope.colaboradorId,

      operacaoId:
        envelope.operacaoId,

      usuarioId:
        envelope.usuarioId,

      filialId:
        envelope.filialId,

      expiraEm:
        envelope.expiraEm,

      podeGravar: false,

      gravacaoExecutada: false

    });

  } catch {

    falhar();

  }

}

function verificarComprovanteRecuperacao({
  comprovante,
  chave,
  usuarioId,
  filiais,
  referencia,
  agora = Date.now()
} = {}) {

  try {

    const envelope = autenticarEnvelope({

      comprovante,
      chave,
      usuarioId,
      filiais,
      referencia,
      agora

    });

    return Object.freeze({

      vinculoVerificado: true,

      finalidadeVerificada: "recuperacao",

      colaboradorId:
        envelope.colaboradorId,

      operacaoId:
        envelope.operacaoId,

      usuarioId:
        envelope.usuarioId,

      filialId:
        envelope.filialId,

      prazoConfirmacaoExpirado:
        agora >= envelope.expiraEm,

      podeGravar: false,

      gravacaoExecutada: false,

      reenvioAutomaticoPermitido: false

    });

  } catch {

    falhar();

  }

}

module.exports = {

  VALIDADE_MS,

  emitirComprovanteClassificacao,

  verificarComprovanteConfirmacao,

  verificarComprovanteRecuperacao

};
