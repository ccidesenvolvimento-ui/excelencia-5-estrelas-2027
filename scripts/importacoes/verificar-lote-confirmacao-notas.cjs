"use strict";

const {
  compararNotasExistentes,
} = require("./comparar-notas-existentes.cjs");

function verificarLoteConfirmacaoNotas(lote, consulta) {
  if (
    !lote ||
    lote.somentePreparacao !== true ||
    lote.necessitaComparacaoNotas !== true ||
    lote.necessitaRevalidacaoTransacional !== true ||
    lote.prontoParaRevalidacaoTransacional !== true ||
    lote.coberturaGlobalVerificada !== false ||
    lote.podeGravar !== false ||
    lote.gravacaoExecutada !== false ||
    !Number.isSafeInteger(lote.quantidade) ||
    lote.quantidade < 1 ||
    lote.quantidade > 10000 ||
    !Array.isArray(lote.registros) ||
    lote.registros.length !== lote.quantidade ||
    !consulta ||
    consulta.somenteLeitura !== true ||
    consulta.coberturaGlobalVerificada !== false ||
    !Array.isArray(consulta.notas) ||
    !Array.isArray(consulta.ajustes)
  ) {
    throw new Error("Lote ou consulta inconsistente.");
  }

  const comparacao = compararNotasExistentes(
    lote.tipo,
    lote.registros,
    consulta.notas,
    consulta.ajustes
  );

  // A RPC nao permite sobrescrever notas,
  // inclusive quando o valor anterior e identico.
  if (
    comparacao.total !== lote.quantidade ||
    comparacao.novasPotenciais !== lote.quantidade ||
    comparacao.inalteradas !== 0 ||
    comparacao.conflitos !== 0 ||
    comparacao.protegidasPorAjuste !== 0 ||
    comparacao.erros.length !== 0 ||
    comparacao.coberturaGlobalVerificada !== false ||
    comparacao.podeGravar !== false ||
    comparacao.gravacaoExecutada !== false
  ) {
    throw new Error(
      "Lote contem notas existentes ou conflitos."
    );
  }

  return {
    ...lote,
    necessitaComparacaoNotas: false,
    comparacaoNotasVisiveisConcluida: true,
    novasPotenciais: comparacao.novasPotenciais,
    coberturaGlobalVerificada: false,
    necessitaRevalidacaoTransacional: true,
    podeGravar: false,
    gravacaoExecutada: false,
  };
}

module.exports = { verificarLoteConfirmacaoNotas };
