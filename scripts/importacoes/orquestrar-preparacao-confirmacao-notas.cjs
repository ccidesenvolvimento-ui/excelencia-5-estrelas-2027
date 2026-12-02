"use strict";

const {
  prepararArquivoConfirmacaoNotas,
} = require("./preparar-arquivo-confirmacao-notas.cjs");

const {
  conciliarArquivoConfirmacaoNotas,
} = require("./conciliar-arquivo-confirmacao-notas.cjs");

const {
  verificarLoteConfirmacaoNotas,
} = require("./verificar-lote-confirmacao-notas.cjs");

const {
  carregarCatalogosCorporativosRh0034,
} = require("../rh0034/carregar-catalogos-corporativos.cjs");

const {
  carregarHistoricoCategorias,
} = require("./carregar-historico-categorias.cjs");

const {
  carregarNotasExistentes,
} = require("./carregar-notas-existentes.cjs");

// O cliente deve vir de uma sessao autenticada e autorizada.
// A futura rota HTTP devera verificar usuario e permissao
// antes de invocar esta funcao.
//
// Este modulo executa apenas SELECT. Nao invoca RPC.
async function orquestrarPreparacaoConfirmacaoNotas({
  cliente,
  filiaisAutorizadas,
  tipo,
  buffer,
  arquivoNome,
  contentType,
}) {
  if (
    !cliente ||
    typeof cliente.from !== "function" ||
    typeof cliente.rpc !== "function" ||
    !Array.isArray(filiaisAutorizadas) ||
    filiaisAutorizadas.length < 1 ||
    filiaisAutorizadas.length > 1000 ||
    filiaisAutorizadas.some(
      id => typeof id !== "string" || !id.trim()
    ) ||
    new Set(filiaisAutorizadas).size !==
      filiaisAutorizadas.length
  ) {
    throw new Error("Contexto autenticado invalido.");
  }

  const arquivo = await prepararArquivoConfirmacaoNotas(
    tipo,
    buffer,
    arquivoNome,
    contentType
  );

  const catalogos =
    await carregarCatalogosCorporativosRh0034(
      cliente,
      filiaisAutorizadas
    );

  if (
    catalogos.paginasCompletas !== true ||
    catalogos.somenteLeitura !== true ||
    catalogos.coberturaGlobalVerificada !== false
  ) {
    throw new Error("Catalogos incompletos.");
  }

  const respostaCategorias = await cliente
    .from("categorias")
    .select("id,nome")
    .order("id", { ascending: true });

  if (
    respostaCategorias.error ||
    !Array.isArray(respostaCategorias.data) ||
    respostaCategorias.data.length !== 8
  ) {
    throw new Error("Categorias indisponiveis.");
  }

  const categorias = respostaCategorias.data;
  const colaboradoresPorId = new Map(
    catalogos.colaboradores.map(p => [p.id, p])
  );

  // Consulta historica apenas para colaboradores com
  // matricula e filial visiveis. A conciliacao valida
  // novamente identidade, participacao e segmento.
  const ids = [...new Set(
    catalogos.colaboradores.map(p => p.id)
  )];

  if (
    ids.length === 0 ||
    ids.some(id =>
      typeof id !== "string" || !id.trim() ||
      !colaboradoresPorId.has(id)
    )
  ) {
    throw new Error("Colaboradores indisponiveis.");
  }

  const historico = await carregarHistoricoCategorias(
    cliente,
    ids
  );

  if (
    historico.paginasCompletas !== true ||
    historico.somenteLeitura !== true ||
    historico.coberturaGlobalVerificada !== false ||
    historico.gravacaoExecutada !== false
  ) {
    throw new Error("Historico incompleto.");
  }

  const lote = conciliarArquivoConfirmacaoNotas(
    arquivo,
    {
      ...catalogos,
      categorias,
      historicos: historico.registros,
    }
  );

  const existentes = await carregarNotasExistentes(
    cliente,
    tipo,
    lote.registros
  );

  if (
    existentes.somenteLeitura !== true ||
    existentes.coberturaGlobalVerificada !== false
  ) {
    throw new Error("Consulta de notas inconsistente.");
  }

  const verificado = verificarLoteConfirmacaoNotas(
    lote,
    existentes
  );

  if (
    verificado.quantidade !== arquivo.total ||
    verificado.novasPotenciais !== arquivo.total ||
    verificado.comparacaoNotasVisiveisConcluida !== true ||
    verificado.coberturaGlobalVerificada !== false ||
    verificado.necessitaRevalidacaoTransacional !== true ||
    verificado.podeGravar !== false ||
    verificado.gravacaoExecutada !== false
  ) {
    throw new Error("Orquestracao inconsistente.");
  }

  return {
    ...verificado,
    somentePreparacao: true,
    necessitaAutorizacaoTransacional: true,
    podeGravar: false,
    gravacaoExecutada: false,
  };
}

module.exports = {
  orquestrarPreparacaoConfirmacaoNotas,
};
