"use strict";

const {
  carregarCatalogoPaginado,
} = require("../rh0034/carregar-catalogo-paginado.cjs");

async function carregarHistoricoCategorias(
  cliente,
  colaboradoresIds
) {
  if (
    !cliente ||
    typeof cliente.from !== "function" ||
    !Array.isArray(colaboradoresIds) ||
    colaboradoresIds.length === 0 ||
    colaboradoresIds.length > 10000 ||
    colaboradoresIds.some(
      id => typeof id !== "string" || !id.trim()
    )
  ) {
    throw new Error("Escopo historico invalido.");
  }

  const ids = [...new Set(colaboradoresIds)];

  if (ids.length !== colaboradoresIds.length) {
    throw new Error("Colaboradores duplicados no escopo.");
  }

  const registros = [];
  const vistos = new Set();

  for (let i = 0; i < ids.length; i += 100) {
    const parte = ids.slice(i, i + 100);

    const resultado = await carregarCatalogoPaginado(
      (inicio, fim) =>
        cliente
          .from("historico_categorias")
          .select(
            [
              "id",
              "colaborador_id",
              "categoria_id",
              "origem",
              "competencia_inicio",
              "competencia_fim",
            ].join(","),
            { count: "exact" }
          )
          .in("colaborador_id", parte)
          .order("id", { ascending: true })
          .range(inicio, fim),
      {
        tamanhoPagina: 500,
        limiteRegistros: 20000,
      }
    );

    if (resultado.paginasCompletas !== true) {
      throw new Error("Paginacao historica incompleta.");
    }

    for (const item of resultado.registros) {
      if (
        !item ||
        !parte.includes(item.colaborador_id) ||
        vistos.has(item.id)
      ) {
        throw new Error("Historico fora do escopo ou duplicado.");
      }

      vistos.add(item.id);
      registros.push(item);
    }
  }

  return {
    registros,
    total: registros.length,
    paginasCompletas: true,
    coberturaGlobalVerificada: false,
    somenteLeitura: true,
    gravacaoExecutada: false,
  };
}

module.exports = { carregarHistoricoCategorias };
