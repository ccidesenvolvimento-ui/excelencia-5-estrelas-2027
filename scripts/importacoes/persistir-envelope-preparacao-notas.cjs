"use strict";

const {
  validarEnvelopeTemporalNotas,
} = require("./envelope-temporal-notas.cjs");

const TTL_MS = 5 * 60 * 1000;

function montarRegistroPreparacao({
  envelope,
  usuarioId,
  chave,
  agoraMs = Date.now(),
}) {
  const validado = validarEnvelopeTemporalNotas({
    envelope,
    usuarioId,
    chave,
    agoraMs,
  });

  if (
    validado.podeGravar !== false ||
    validado.gravacaoExecutada !== false ||
    validado.necessitaRevalidacaoTransacional !== true
  ) {
    throw new Error("Contrato temporal inseguro.");
  }

  const vinculo = validado.vinculoConfiavel;

  if (
    vinculo.podeGravar !== false ||
    vinculo.gravacaoExecutada !== false ||
    vinculo.somenteIntegridade !== true
  ) {
    throw new Error("Vinculo de preparacao inseguro.");
  }

  const criadoEm = validado.expiraEm - TTL_MS;

  if (
    !Number.isSafeInteger(criadoEm) ||
    criadoEm < 0 ||
    criadoEm > agoraMs
  ) {
    throw new Error("Periodo de preparacao invalido.");
  }

  return {
    identificador: validado.identificador,
    usuario_id: vinculo.usuarioId.toLowerCase(),
    tipo: vinculo.tipo,
    arquivo_nome: vinculo.arquivoNome,
    sha256: vinculo.sha256,
    resumo_registros: vinculo.resumoRegistros,
    assinatura_vinculo: vinculo.assinatura,
    quantidade: vinculo.quantidade,
    criado_em: new Date(criadoEm).toISOString(),
    expira_em: new Date(validado.expiraEm).toISOString(),
  };
}

// Interface exclusiva para codigo confiavel do servidor.
// O chamador deve ter validado sessao, autorizacao e XLSX.
// O gateway nao pode ser fornecido pelo navegador.
// Este modulo nao autoriza confirmacao de notas.
async function persistirEnvelopePreparacaoNotas({
  envelope,
  usuarioId,
  chave,
  inserir,
  agoraMs = Date.now(),
}) {
  if (typeof inserir !== "function") {
    throw new Error("Persistencia confiavel indisponivel.");
  }

  const registro = montarRegistroPreparacao({
    envelope,
    usuarioId,
    chave,
    agoraMs,
  });

  const resultado = await inserir(
    Object.freeze({ ...registro })
  );

  if (
    !resultado ||
    resultado.erro ||
    resultado.identificador !== registro.identificador
  ) {
    throw new Error("Persistencia nao confirmada.");
  }

  return {
    identificador: registro.identificador,
    expiraEm: new Date(
      registro.expira_em
    ).getTime(),
    persistenciaConfirmada: true,
    necessitaRevalidacaoTransacional: true,
    podeGravar: false,
    gravacaoExecutada: false,
  };
}

module.exports = {
  montarRegistroPreparacao,
  persistirEnvelopePreparacaoNotas,
};
