"use strict";

/**
 * Carrega paginas de um catalogo com verificacao de
 * contagem e identificadores.
 *
 * consultarPagina(inicio, fim) deve retornar:
 * { data, count, error }
 *
 * A consulta deve ter ordenacao estavel por id.
 * Nao acessa o banco diretamente.
 */
async function carregarCatalogoPaginado(
  consultarPagina,
  opcoes = {}
) {
  if (typeof consultarPagina !== "function") {
    throw new Error("Consulta paginada invalida.");
  }

  const tamanho = opcoes.tamanhoPagina ?? 500;
  const limite = opcoes.limiteRegistros ?? 20000;

  if (
    !Number.isSafeInteger(tamanho) ||
    tamanho < 1 ||
    tamanho > 1000 ||
    !Number.isSafeInteger(limite) ||
    limite < 1
  ) {
    throw new Error("Limites de paginacao invalidos.");
  }

  const registros = [];
  const vistos = new Set();
  let totalEsperado = null;
  let ultimoId = null;

  while (true) {
    const inicio = registros.length;
    const fim = inicio + tamanho - 1;

    const resposta = await consultarPagina(inicio, fim);

    if (
      !resposta ||
      resposta.error ||
      !Array.isArray(resposta.data) ||
      !Number.isSafeInteger(resposta.count) ||
      resposta.count < 0
    ) {
      throw new Error("Falha ou contagem ausente na consulta.");
    }

    if (totalEsperado === null) {
      totalEsperado = resposta.count;

      if (totalEsperado > limite) {
        throw new Error("Catalogo excede o limite permitido.");
      }
    } else if (resposta.count !== totalEsperado) {
      throw new Error("Contagem mudou durante a paginacao.");
    }

    const pagina = resposta.data;
    const restantes = totalEsperado - registros.length;
    const esperadosNaPagina = Math.min(tamanho, restantes);

    if (
      esperadosNaPagina < 0 ||
      pagina.length !== esperadosNaPagina
    ) {
      throw new Error("Pagina incompleta ou inconsistente.");
    }

    for (const item of pagina) {
      const id = item?.id;

      if (
        typeof id !== "string" ||
        !id.trim() ||
        vistos.has(id) ||
        (ultimoId !== null && id <= ultimoId)
      ) {
        throw new Error(
          "Identificador duplicado ou ordem inconsistente."
        );
      }

      vistos.add(id);
      ultimoId = id;
      registros.push(item);
    }

    if (registros.length === totalEsperado) {
      break;
    }
  }

  return {
    registros,
    total: totalEsperado,
    paginasCompletas: true,
    // Paginas completas nao comprovam visibilidade global:
    // o RLS pode ocultar outros registros.
    coberturaGlobalVerificada: false,
  };
}

module.exports = { carregarCatalogoPaginado };
