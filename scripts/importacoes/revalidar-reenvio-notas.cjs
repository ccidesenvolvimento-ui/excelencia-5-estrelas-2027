"use strict";

const {
  createHash,
  timingSafeEqual,
} = require("node:crypto");

const {
  verificarVinculoPreparacaoNotas,
} = require("./vincular-preparacao-notas.cjs");

const LIMITE = 10 * 1024 * 1024;
const HEX = /^[a-f0-9]{64}$/;

function compararHash(a, b) {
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

// Contrato exclusivamente interno do servidor.
// O vinculo original deve ter origem confiavel.
// A funcao reconstruir deve ser fornecida pelo
// servidor e nunca pelo navegador.
//
// Este modulo nao executa RPC nem autoriza escrita.
async function revalidarReenvioNotas({
  usuarioId,
  buffer,
  vinculoConfiavel,
  chave,
  reconstruir,
}) {
  if (
    !vinculoConfiavel ||
    typeof vinculoConfiavel !== "object" ||
    !Buffer.isBuffer(buffer) ||
    buffer.length < 4 ||
    buffer.length > LIMITE ||
    buffer.subarray(0, 4).toString("hex") !==
      "504b0304" ||
    !Buffer.isBuffer(chave) ||
    chave.length < 32 ||
    typeof reconstruir !== "function"
  ) {
    throw new Error("Reenvio invalido.");
  }

  const sha256 = createHash("sha256")
    .update(buffer)
    .digest("hex");

  // Rejeita bytes divergentes antes de reconstruir.
  if (!compararHash(
    sha256,
    vinculoConfiavel.sha256
  )) {
    throw new Error("Arquivo reenviado divergente.");
  }

  // Reconstrucao deve acontecer no servidor.
  // O lote nao pode ser recebido do navegador.
  const lote = await reconstruir({
    tipo: vinculoConfiavel.tipo,
    arquivoNome: vinculoConfiavel.arquivoNome,
    buffer,
  });

  const verificacao =
    verificarVinculoPreparacaoNotas(
      vinculoConfiavel,
      {
        usuarioId,
        buffer,
        lote,
        chave,
      }
    );

  if (
    verificacao.integridadeLocalVerificada !== true ||
    verificacao.necessitaRevalidacaoTransacional !== true ||
    verificacao.coberturaGlobalVerificada !== false ||
    verificacao.podeGravar !== false ||
    verificacao.gravacaoExecutada !== false
  ) {
    throw new Error("Revalidacao inconsistente.");
  }

  // Nao devolve registros nem assinatura.
  return {
    integridadeLocalVerificada: true,
    quantidade: vinculoConfiavel.quantidade,
    necessitaRevalidacaoTransacional: true,
    coberturaGlobalVerificada: false,
    podeGravar: false,
    gravacaoExecutada: false,
  };
}

module.exports = { revalidarReenvioNotas };
