"use strict";

const {
  createHmac,
  randomBytes,
  timingSafeEqual,
} = require("node:crypto");

const VERSAO = 1;
const TTL_MS = 5 * 60 * 1000;
const LIMITE = 4096;
const HEX = /^[a-f0-9]{64}$/;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DOMINIO =
  "excelencia-2027:preparacao-notas:envelope:v1:";

function validarChave(chave) {
  if (!Buffer.isBuffer(chave) || chave.length < 32) {
    throw new Error("Chave invalida.");
  }
}

function validarVinculo(vinculo) {
  if (
    !vinculo ||
    typeof vinculo !== "object" ||
    Array.isArray(vinculo) ||
    vinculo.versao !== 1 ||
    typeof vinculo.usuarioId !== "string" ||
    !UUID.test(vinculo.usuarioId) ||
    typeof vinculo.tipo !== "string" ||
    ![
      "produtividade",
      "dirigibilidade",
      "jornada",
      "treinamentos",
    ].includes(vinculo.tipo) ||
    typeof vinculo.arquivoNome !== "string" ||
    !vinculo.arquivoNome.endsWith(".xlsx") ||
    !HEX.test(vinculo.sha256) ||
    !HEX.test(vinculo.resumoRegistros) ||
    !HEX.test(vinculo.assinatura) ||
    !Number.isSafeInteger(vinculo.quantidade) ||
    vinculo.quantidade < 1 ||
    vinculo.quantidade > 10000 ||
    vinculo.somenteIntegridade !== true ||
    vinculo.coberturaGlobalVerificada !== false ||
    vinculo.podeGravar !== false ||
    vinculo.gravacaoExecutada !== false
  ) {
    throw new Error("Vinculo invalido.");
  }
}

function assinar(payload, chave) {
  return createHmac("sha256", chave)
    .update(DOMINIO)
    .update(payload)
    .digest("hex");
}

function instanteValido(agoraMs) {
  if (
    !Number.isSafeInteger(agoraMs) ||
    agoraMs < 0
  ) {
    throw new Error("Relogio invalido.");
  }
}

function criarEnvelopeTemporalNotas({
  vinculoConfiavel,
  chave,
  agoraMs = Date.now(),
}) {
  validarChave(chave);
  instanteValido(agoraMs);
  validarVinculo(vinculoConfiavel);

  // Receber somente um vinculo produzido e validado
  // pelo servidor, jamais dados arbitrarios do cliente.
  const corpo = {
    versao: VERSAO,
    emitidoEm: agoraMs,
    expiraEm: agoraMs + TTL_MS,
    identificador: randomBytes(16).toString("hex"),
    vinculo: {
      ...vinculoConfiavel,
    },
  };

  if (!Number.isSafeInteger(corpo.expiraEm)) {
    throw new Error("Expiracao invalida.");
  }

  const payload = Buffer
    .from(JSON.stringify(corpo), "utf8")
    .toString("base64url");

  const assinatura = assinar(payload, chave);
  const envelope = `${payload}.${assinatura}`;

  if (envelope.length > LIMITE) {
    throw new Error("Envelope excessivo.");
  }

  return envelope;
}

function validarEnvelopeTemporalNotas({
  envelope,
  usuarioId,
  chave,
  agoraMs = Date.now(),
}) {
  validarChave(chave);
  instanteValido(agoraMs);

  if (
    typeof envelope !== "string" ||
    envelope.length < 10 ||
    envelope.length > LIMITE
  ) {
    throw new Error("Envelope invalido.");
  }

  const partes = envelope.split(".");

  if (
    partes.length !== 2 ||
    !/^[A-Za-z0-9_-]+$/.test(partes[0]) ||
    !HEX.test(partes[1])
  ) {
    throw new Error("Formato de envelope invalido.");
  }

  const [payload, assinatura] = partes;
  const assinaturaEsperada = assinar(payload, chave);

  // Nao interpretar dados antes de autenticar.
  if (!timingSafeEqual(
    Buffer.from(assinatura, "hex"),
    Buffer.from(assinaturaEsperada, "hex")
  )) {
    throw new Error("Envelope adulterado.");
  }

  let corpo;

  try {
    corpo = JSON.parse(
      Buffer.from(payload, "base64url")
        .toString("utf8")
    );
  } catch {
    throw new Error("Conteudo de envelope invalido.");
  }

  if (
    !corpo ||
    typeof corpo !== "object" ||
    Array.isArray(corpo) ||
    corpo.versao !== VERSAO ||
    !Number.isSafeInteger(corpo.emitidoEm) ||
    !Number.isSafeInteger(corpo.expiraEm) ||
    !/^[a-f0-9]{32}$/.test(corpo.identificador) ||
    corpo.expiraEm - corpo.emitidoEm !== TTL_MS ||
    corpo.emitidoEm > agoraMs ||
    agoraMs >= corpo.expiraEm
  ) {
    throw new Error("Envelope expirado ou invalido.");
  }

  validarVinculo(corpo.vinculo);

  if (
    typeof usuarioId !== "string" ||
    !UUID.test(usuarioId) ||
    corpo.vinculo.usuarioId.toLowerCase() !==
      usuarioId.toLowerCase()
  ) {
    throw new Error("Usuario divergente.");
  }

  // Um envelope valido nao autoriza escrita.
  // Seu identificador ainda nao possui controle
  // de consumo unico nem revogacao.
  return {
    vinculoConfiavel: structuredClone(corpo.vinculo),
    identificador: corpo.identificador,
    expiraEm: corpo.expiraEm,
    necessitaRevalidacaoTransacional: true,
    coberturaGlobalVerificada: false,
    podeGravar: false,
    gravacaoExecutada: false,
  };
}

module.exports = {
  criarEnvelopeTemporalNotas,
  validarEnvelopeTemporalNotas,
};
