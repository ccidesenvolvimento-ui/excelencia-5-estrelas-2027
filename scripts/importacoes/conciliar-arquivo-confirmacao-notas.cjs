"use strict";

const {
  conciliarNotas,
} = require("./conciliar-notas.cjs");

const {
  validarCategoriasHistoricas,
} = require("./validar-categorias-historicas.cjs");

const {
  prepararConfirmacaoNotas,
} = require("./preparar-confirmacao-notas.cjs");

function conciliarArquivoConfirmacaoNotas(
  arquivo,
  catalogos
) {
  if (
    !arquivo ||
    arquivo.somentePreparacao !== true ||
    arquivo.necessitaConciliacao !== true ||
    arquivo.necessitaRevalidacaoTransacional !== true ||
    arquivo.coberturaGlobalVerificada !== false ||
    arquivo.podeGravar !== false ||
    arquivo.gravacaoExecutada !== false ||
    !Number.isSafeInteger(arquivo.total) ||
    arquivo.total < 1 ||
    arquivo.total > 10000 ||
    !Array.isArray(arquivo.registros) ||
    arquivo.registros.length !== arquivo.total ||
    !catalogos ||
    catalogos.paginasCompletas !== true ||
    catalogos.somenteLeitura !== true ||
    catalogos.coberturaGlobalVerificada !== false ||
    !Array.isArray(catalogos.filiais) ||
    !Array.isArray(catalogos.colaboradores) ||
    !Array.isArray(catalogos.categorias) ||
    !Array.isArray(catalogos.historicos) ||
    !Array.isArray(catalogos.filiaisAutorizadas) ||
    catalogos.categorias.length !== 8
  ) {
    throw new Error(
      "Arquivo ou catalogos nao elegiveis para conciliacao."
    );
  }

  const conciliacao = conciliarNotas(
    arquivo.registros,
    catalogos.filiais,
    catalogos.colaboradores,
    catalogos.categorias,
    catalogos.filiaisAutorizadas,
    { usarHistorico: true }
  );

  if (
    conciliacao.total !== arquivo.total ||
    conciliacao.bloqueados !== 0 ||
    conciliacao.conciliados !== arquivo.total ||
    conciliacao.registros.length !== arquivo.total ||
    conciliacao.podeGravar !== false ||
    conciliacao.gravacaoExecutada !== false
  ) {
    throw new Error(
      "Lote bloqueado por divergencia de cadastro ou filial."
    );
  }

  const historico = validarCategoriasHistoricas(
    conciliacao.registros,
    catalogos.historicos,
    catalogos.categorias
  );

  if (
    historico.total !== arquivo.total ||
    historico.aprovados !== arquivo.total ||
    historico.bloqueados !== 0 ||
    historico.somenteLeitura !== true ||
    historico.podeGravar !== false ||
    historico.gravacaoExecutada !== false
  ) {
    throw new Error(
      "Lote bloqueado por categoria historica."
    );
  }

  const preparado = prepararConfirmacaoNotas(
    arquivo.tipo,
    conciliacao.registros,
    arquivo.arquivoNome,
    arquivo.sha256
  );

  if (
    preparado.quantidade !== arquivo.total ||
    preparado.prontoParaRevalidacaoTransacional !== true ||
    preparado.coberturaGlobalVerificada !== false ||
    preparado.gravacaoExecutada !== false
  ) {
    throw new Error(
      "Preparacao transacional inconsistente."
    );
  }

  return {
    ...preparado,
    somentePreparacao: true,
    necessitaComparacaoNotas: true,
    necessitaRevalidacaoTransacional: true,
    podeGravar: false,
    gravacaoExecutada: false,
  };
}

module.exports = {
  conciliarArquivoConfirmacaoNotas,
};
