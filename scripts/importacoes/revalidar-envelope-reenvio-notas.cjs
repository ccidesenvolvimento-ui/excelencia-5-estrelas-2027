"use strict";

const {
  validarEnvelopeTemporalNotas,
} = require("./envelope-temporal-notas.cjs");

const {
  revalidarReenvioNotas,
} = require("./revalidar-reenvio-notas.cjs");

// Somente contrato interno de leitura.
// Nao autentica a sessao HTTP nem concede
// permissao para confirmar registros.
async function revalidarEnvelopeReenvioNotas({
  envelope,
  usuarioId,
  buffer,
  chave,
  reconstruir,
  agoraMs = Date.now(),
}) {
  // Autenticidade, identidade e prazo devem ser
  // validados antes de processar o XLSX.
  const temporal = validarEnvelopeTemporalNotas({
    envelope,
    usuarioId,
    chave,
    agoraMs,
  });

  const resultado = await revalidarReenvioNotas({
    usuarioId,
    buffer,
    vinculoConfiavel: temporal.vinculoConfiavel,
    chave,
    reconstruir,
  });

  if (
    resultado.integridadeLocalVerificada !== true ||
    resultado.podeGravar !== false ||
    resultado.gravacaoExecutada !== false
  ) {
    throw new Error("Revalidacao insegura.");
  }

  return {
    integridadeLocalVerificada: true,
    quantidade: resultado.quantidade,
    expiraEm: temporal.expiraEm,
    necessitaRevalidacaoTransacional: true,
    coberturaGlobalVerificada: false,
    podeGravar: false,
    gravacaoExecutada: false,
  };
}

module.exports = {
  revalidarEnvelopeReenvioNotas,
};
