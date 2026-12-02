"use strict";

const {
  carregarCatalogoPaginado,
} = require("../rh0034/carregar-catalogo-paginado.cjs");

const TIPOS = new Set([
  "produtividade",
  "dirigibilidade",
  "jornada",
  "treinamentos",
]);

function lotes(valores, tamanho = 100) {
  const partes = [];
  for (let i = 0; i < valores.length; i += tamanho) {
    partes.push(valores.slice(i, i + tamanho));
  }
  return partes;
}

async function carregarNotasExistentes(
  cliente,
  tipo,
  registros
) {
  if (
    !cliente ||
    typeof cliente.from !== "function" ||
    !TIPOS.has(tipo) ||
    !Array.isArray(registros) ||
    !registros.length ||
    registros.length > 10000
  ) {
    throw new Error("Consulta de notas invalida.");
  }

  const ids = [
    ...new Set(registros.map(r => r.colaboradorId)),
  ];

  const competencias = [
    ...new Set(registros.map(r => r.competencia)),
  ];

  if (
    ids.some(v => typeof v !== "string" || !v.trim()) ||
    competencias.some(v =>
      typeof v !== "string" ||
      !/^2027-(0[1-9]|1[0-2])-01$/.test(v)
    )
  ) {
    throw new Error("Escopo das notas invalido.");
  }

  async function consultar(
    tabela,
    colunas,
    coluna,
    valores,
    filtro = null
  ) {
    const resposta = [];

    for (const parte of lotes(valores)) {
      const paginas = await carregarCatalogoPaginado(
        (inicio, fim) => {
          let consulta = cliente
            .from(tabela)
            .select(colunas, { count: "exact" })
            .in(coluna, parte);

          if (filtro) {
            consulta = consulta.eq(filtro.coluna, filtro.valor);
          }

          return consulta
            .order("id", { ascending: true })
            .range(inicio, fim);
        },
        {
          tamanhoPagina: 500,
          limiteRegistros: 20000,
        }
      );

      resposta.push(...paginas.registros);
    }

    const vistos = new Set();

    for (const item of resposta) {
      if (vistos.has(item.id)) {
        throw new Error("Consulta retornou itens duplicados.");
      }
      vistos.add(item.id);
    }

    return resposta;
  }

  // ajustes_notas.id e BIGINT, diferentemente dos UUID
  // usados nos outros catalogos. Paginar por ordem numerica.
  async function consultarAjustes(idsNotas) {
    const encontrados = [];
    const vistos = new Set();

    function idNumerico(valor) {
      if (
        typeof valor === "number" &&
        (!Number.isSafeInteger(valor) || valor <= 0)
      ) {
        throw new Error("ID numerico inseguro.");
      }

      if (
        typeof valor !== "number" &&
        (typeof valor !== "string" ||
          !/^[1-9][0-9]*$/.test(valor))
      ) {
        throw new Error("ID de ajuste invalido.");
      }

      const numero = BigInt(valor);

      if (numero <= 0n) {
        throw new Error("ID de ajuste invalido.");
      }

      return numero;
    }

    for (const parte of lotes(idsNotas)) {
      let total = null;
      let anterior = null;
      let inicio = 0;

      while (true) {
        const { data, count, error } = await cliente
          .from("ajustes_notas")
          .select("id,nota_mensal_id", { count: "exact" })
          .in("nota_mensal_id", parte)
          .order("id", { ascending: true })
          .range(inicio, inicio + 499);

        if (
          error ||
          !Array.isArray(data) ||
          !Number.isSafeInteger(count) ||
          count < 0 ||
          count > 20000 ||
          (total !== null && count !== total)
        ) {
          throw new Error("Consulta de ajustes inconsistente.");
        }

        if (total === null) total = count;

        const esperado = Math.min(500, total - inicio);

        if (data.length !== esperado) {
          throw new Error("Pagina de ajustes incompleta.");
        }

        for (const ajuste of data) {
          const id = idNumerico(ajuste?.id);
          const chave = id.toString();

          if (
            anterior !== null && id <= anterior ||
            vistos.has(chave) ||
            !parte.includes(ajuste?.nota_mensal_id)
          ) {
            throw new Error("Historico de ajustes inconsistente.");
          }

          vistos.add(chave);
          anterior = id;
          encontrados.push(ajuste);
        }

        inicio += data.length;

        if (inicio === total) break;
      }
    }

    return encontrados;
  }

  const notasBrutas = await consultar(
    "notas_mensais",
    [
      "id",
      "colaborador_id",
      "competencia",
      "estrela",
      "nota",
      "fonte_dirigibilidade",
    ].join(","),
    "colaborador_id",
    ids,
    { coluna: "estrela", valor: tipo }
  );

  const meses = new Set(competencias);

  const notas = notasBrutas.filter(n =>
    meses.has(n.competencia)
  );

  const idsNotas = notas.map(n => n.id);

  const ajustes = idsNotas.length
    ? await consultarAjustes(idsNotas)
    : [];

  // O cliente mantém RLS; não certifica inexistência global.
  return {
    notas,
    ajustes,
    coberturaGlobalVerificada: false,
    somenteLeitura: true,
  };
}

module.exports = { carregarNotasExistentes };
