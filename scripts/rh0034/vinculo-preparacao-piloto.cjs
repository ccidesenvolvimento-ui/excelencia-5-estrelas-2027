"use strict";

const {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual
} = require("node:crypto");

const {
  prepararParametros
} = require("./gateway-confirmacao-piloto.cjs");

const VERSAO = 1;
const VALIDADE_MS = 5 * 60 * 1000;

const FINALIDADE =
  "excelencia2027:rh0034:preparacao:piloto:v1";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const HEX64 = /^[a-f0-9]{64}$/;
const HEX32 = /^[a-f0-9]{32}$/;

function falhar() {

  throw new Error(
    "Comprovante RH0034 invalido ou expirado."
  );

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

function normalizarFiliais(filiais) {

  if (
    !Array.isArray(filiais) ||
    filiais.length === 0 ||
    filiais.length > 10000 ||
    !filiais.every(
      id => typeof id === "string" &&
        UUID.test(id)
    )
  ) {

    falhar();

  }

  const normalizadas =
    filiais.map(id => id.toLowerCase());

  if (
    new Set(normalizadas).size !==
      normalizadas.length
  ) {

    falhar();

  }

  return normalizadas.sort();

}

function sha256(valor) {

  return createHash("sha256")
    .update(valor)
    .digest("hex");

}

function reconstruirResumo({
  usuarioId,
  filiais,
  buffer,
  registros
}) {

  const parametros = prepararParametros({
    usuarioId,
    buffer,
    registros
  });

  const escopo = normalizarFiliais(filiais);

  return {

    usuarioId: parametros.usuarioId,

    arquivoSha256: parametros.sha256,

    registrosSha256: sha256(
      JSON.stringify(parametros.registros)
    ),

    escopoSha256: sha256(
      JSON.stringify(escopo)
    ),

    quantidade: parametros.quantidade

  };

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

function emitirComprovanteRh0034({
  chave,
  agora = Date.now(),
  usuarioId,
  filiais,
  buffer,
  registros
} = {}) {

  validarChave(chave);
  validarInstante(agora);

  const resumo = reconstruirResumo({
    usuarioId,
    filiais,
    buffer,
    registros
  });

  const envelope = {

    versao: VERSAO,
    finalidade: FINALIDADE,

    preparacaoId:
      randomBytes(16).toString("hex"),

    emitidoEm: agora,

    expiraEm: agora + VALIDADE_MS,

    ...resumo

  };

  const payload = Buffer.from(
    JSON.stringify(envelope),
    "utf8"
  ).toString("base64url");

  const assinatura = assinar(
    payload,
    chave
  );

  return Object.freeze({

    comprovante: payload + "." + assinatura,

    preparacaoId: envelope.preparacaoId,

    expiraEm: envelope.expiraEm,

    quantidade: envelope.quantidade,

    podeConfirmar: false,

    gravacaoExecutada: false

  });

}

function verificarComprovanteRh0034({
  comprovante,
  chave,
  agora = Date.now(),
  usuarioId,
  filiais,
  buffer,
  registros
} = {}) {

  try {

    validarChave(chave);
    validarInstante(agora);

    if (
      typeof comprovante !== "string" ||
      comprovante.length > 4096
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

    const esperada = assinar(
      payload,
      chave
    );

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
      bytes.toString("base64url") !==
        payload
    ) {

      falhar();

    }

    const envelope = JSON.parse(
      bytes.toString("utf8")
    );

    if (
      !envelope ||
      typeof envelope !== "object" ||
      Array.isArray(envelope) ||
      Object.keys(envelope).length !== 10 ||
      envelope.versao !== VERSAO ||
      envelope.finalidade !== FINALIDADE ||
      !HEX32.test(envelope.preparacaoId) ||
      !Number.isSafeInteger(envelope.emitidoEm) ||
      !Number.isSafeInteger(envelope.expiraEm) ||
      envelope.emitidoEm <= 0 ||
      envelope.expiraEm !==
        envelope.emitidoEm + VALIDADE_MS ||
      agora < envelope.emitidoEm ||
      agora >= envelope.expiraEm
    ) {

      falhar();

    }

    const resumo = reconstruirResumo({
      usuarioId,
      filiais,
      buffer,
      registros
    });

    for (
      const [campo, valor]
      of Object.entries(resumo)
    ) {

      if (envelope[campo] !== valor) {

        falhar();

      }

    }

    return Object.freeze({

      vinculoVerificado: true,

      preparacaoId: envelope.preparacaoId,

      arquivoSha256: resumo.arquivoSha256,

      registrosSha256: resumo.registrosSha256,

      quantidade: resumo.quantidade,

      expiraEm: envelope.expiraEm,

      podeConfirmar: false,

      gravacaoExecutada: false

    });

  } catch {

    falhar();

  }

}

module.exports = {

  VALIDADE_MS,

  emitirComprovanteRh0034,

  verificarComprovanteRh0034

};
