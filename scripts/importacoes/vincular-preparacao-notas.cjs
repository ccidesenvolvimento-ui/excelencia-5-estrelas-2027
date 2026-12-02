"use strict";

const {
  createHash,
  createHmac,
  timingSafeEqual,
} = require("node:crypto");

const {
  prepararConfirmacaoNotas,
} = require("./preparar-confirmacao-notas.cjs");

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const HEX = /^[a-f0-9]{64}$/;
const VERSAO = 1;
const LIMITE = 10 * 1024 * 1024;

function hash(valor) {
  return createHash("sha256")
    .update(valor)
    .digest("hex");
}

function validarChave(chave) {
  if (!Buffer.isBuffer(chave) || chave.length < 32) {
    throw new Error("Chave de integridade invalida.");
  }
}

function compararHex(a, b) {
  if (
    typeof a !== "string" ||
    typeof b !== "string" ||
    !HEX.test(a) ||
    !HEX.test(b)
  ) {
    return false;
  }

  return timingSafeEqual(
    Buffer.from(a, "hex"),
    Buffer.from(b, "hex")
  );
}

function validarEntrada({
  usuarioId,
  buffer,
  lote,
  chave,
}) {
  validarChave(chave);

  if (
    typeof usuarioId !== "string" ||
    !UUID.test(usuarioId) ||
    !Buffer.isBuffer(buffer) ||
    buffer.length < 4 ||
    buffer.length > LIMITE ||
    buffer.subarray(0, 4).toString("hex") !==
      "504b0304" ||
    !lote ||
    lote.somentePreparacao !== true ||
    lote.prontoParaRevalidacaoTransacional !== true ||
    lote.comparacaoNotasVisiveisConcluida !== true ||
    lote.necessitaAutorizacaoTransacional !== true ||
    lote.necessitaRevalidacaoTransacional !== true ||
    lote.coberturaGlobalVerificada !== false ||
    lote.podeGravar !== false ||
    lote.gravacaoExecutada !== false ||
    !Number.isSafeInteger(lote.quantidade) ||
    lote.quantidade < 1 ||
    lote.quantidade > 10000 ||
    lote.novasPotenciais !== lote.quantidade ||
    !Array.isArray(lote.registros) ||
    lote.registros.length !== lote.quantidade
  ) {
    throw new Error("Preparacao nao elegivel.");
  }

  const sha256 = hash(buffer);

  if (!compararHex(sha256, lote.sha256)) {
    throw new Error("Arquivo diferente do preparado.");
  }

  // Reutiliza o contrato de registros validado para a RPC.
  // Nao substitui a conciliacao nem a verificacao SQL.
  const preparado = prepararConfirmacaoNotas(
    lote.tipo,
    lote.registros,
    lote.arquivoNome,
    sha256
  );

  if (
    preparado.quantidade !== lote.quantidade ||
    preparado.gravacaoExecutada !== false ||
    preparado.coberturaGlobalVerificada !== false ||
    preparado.prontoParaRevalidacaoTransacional !== true
  ) {
    throw new Error("Registros inconsistentes.");
  }

  const registrosCanonicos = preparado.registros.map(
    registro => [
      registro.linha,
      registro.colaboradorId.toLowerCase(),
      registro.filialId.toLowerCase(),
      registro.competencia,
      registro.segmento,
      registro.nota,
      registro.fonteDirigibilidade,
    ]
  );

  return {
    versao: VERSAO,
    usuarioId: usuarioId.toLowerCase(),
    tipo: preparado.tipo,
    arquivoNome: preparado.arquivoNome,
    sha256,
    quantidade: preparado.quantidade,
    resumoRegistros: hash(
      JSON.stringify(registrosCanonicos)
    ),
  };
}

function assinar(dados, chave) {
  return createHmac("sha256", chave)
    .update(JSON.stringify([
      dados.versao,
      dados.usuarioId,
      dados.tipo,
      dados.arquivoNome,
      dados.sha256,
      dados.quantidade,
      dados.resumoRegistros,
    ]))
    .digest("hex");
}

function criarVinculoPreparacaoNotas(entrada) {
  const dados = validarEntrada(entrada);

  return {
    ...dados,
    assinatura: assinar(dados, entrada.chave),
    somenteIntegridade: true,
    coberturaGlobalVerificada: false,
    podeGravar: false,
    gravacaoExecutada: false,
  };
}

function verificarVinculoPreparacaoNotas(
  vinculo,
  entrada
) {
  if (
    !vinculo ||
    vinculo.versao !== VERSAO ||
    vinculo.somenteIntegridade !== true ||
    vinculo.coberturaGlobalVerificada !== false ||
    vinculo.podeGravar !== false ||
    vinculo.gravacaoExecutada !== false
  ) {
    throw new Error("Vinculo invalido.");
  }

  const esperado = criarVinculoPreparacaoNotas(entrada);

  for (const campo of [
    "versao",
    "usuarioId",
    "tipo",
    "arquivoNome",
    "quantidade",
  ]) {
    if (vinculo[campo] !== esperado[campo]) {
      throw new Error("Contexto de preparacao alterado.");
    }
  }

  for (const campo of [
    "sha256",
    "resumoRegistros",
    "assinatura",
  ]) {
    if (!compararHex(vinculo[campo], esperado[campo])) {
      throw new Error("Integridade da preparacao invalida.");
    }
  }

  return {
    integridadeLocalVerificada: true,
    necessitaRevalidacaoTransacional: true,
    coberturaGlobalVerificada: false,
    podeGravar: false,
    gravacaoExecutada: false,
  };
}

module.exports = {
  criarVinculoPreparacaoNotas,
  verificarVinculoPreparacaoNotas,
};
