"use strict";

function normalizar(valor) {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function dataISO(valor) {
  if (
    typeof valor !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(valor)
  ) {
    throw new Error("Data historica invalida.");
  }

  const data = new Date(`${valor}T00:00:00Z`);

  if (
    !Number.isFinite(data.getTime()) ||
    data.toISOString().slice(0, 10) !== valor
  ) {
    throw new Error("Data historica impossivel.");
  }

  return valor;
}

function validarCategoriasHistoricas(
  registros,
  historicos,
  categorias
) {
  if (
    !Array.isArray(registros) ||
    !Array.isArray(historicos) ||
    !Array.isArray(categorias)
  ) {
    throw new Error("Catalogos invalidos.");
  }

  const categoriasPorId = new Map();
  const periodosPorPessoa = new Map();
  const vistos = new Set();

  for (const categoria of categorias) {
    if (
      !Number.isInteger(categoria?.id) ||
      categoria.id < 1 ||
      typeof categoria.nome !== "string" ||
      !categoria.nome.trim() ||
      categoriasPorId.has(categoria.id)
    ) {
      throw new Error("Categoria invalida ou duplicada.");
    }

    categoriasPorId.set(categoria.id, categoria);
  }

  for (const periodo of historicos) {
    if (
      !periodo ||
      typeof periodo.colaborador_id !== "string" ||
      !periodo.colaborador_id.trim() ||
      !["automatica", "manual", "nao_participa"]
        .includes(periodo.origem)
    ) {
      throw new Error("Historico inconsistente.");
    }

    const inicio = dataISO(periodo.competencia_inicio);
    const fim = periodo.competencia_fim == null
      ? null
      : dataISO(periodo.competencia_fim);

    if (fim !== null && fim < inicio) {
      throw new Error("Periodo historico invertido.");
    }

    if (
      periodo.origem === "nao_participa"
        ? periodo.categoria_id !== null
        : !categoriasPorId.has(periodo.categoria_id)
    ) {
      throw new Error("Categoria historica inconsistente.");
    }

    const periodos =
      periodosPorPessoa.get(periodo.colaborador_id) ?? [];

    periodos.push({
      inicio,
      fim,
      origem: periodo.origem,
      categoriaId: periodo.categoria_id,
    });

    periodosPorPessoa.set(
      periodo.colaborador_id,
      periodos
    );
  }

  for (const periodos of periodosPorPessoa.values()) {
    periodos.sort((a, b) =>
      a.inicio.localeCompare(b.inicio)
    );

    for (let i = 1; i < periodos.length; i++) {
      const anterior = periodos[i - 1];

      if (
        anterior.fim === null ||
        anterior.fim >= periodos[i].inicio
      ) {
        throw new Error(
          "Historico com periodos sobrepostos."
        );
      }
    }
  }

  const erros = [];
  let aprovados = 0;

  for (const registro of registros) {
    if (
      !registro ||
      !Number.isSafeInteger(registro.linha) ||
      typeof registro.colaboradorId !== "string" ||
      !registro.colaboradorId.trim() ||
      typeof registro.segmento !== "string" ||
      !registro.segmento.trim() ||
      !/^2027-(0[1-9]|1[0-2])-01$/.test(
        registro.competencia ?? ""
      )
    ) {
      throw new Error("Registro historico invalido.");
    }

    const chave = JSON.stringify([
      registro.colaboradorId,
      registro.competencia,
    ]);

    if (vistos.has(chave)) {
      throw new Error("Registro repetido no lote.");
    }

    vistos.add(chave);

    const encontrados = (
      periodosPorPessoa.get(registro.colaboradorId) ?? []
    ).filter(periodo =>
      periodo.inicio <= registro.competencia &&
      (periodo.fim === null ||
        periodo.fim >= registro.competencia)
    );

    const problemas = [];

    if (encontrados.length !== 1) {
      problemas.push(
        "Categoria historica ausente ou ambigua."
      );
    } else if (
      encontrados[0].origem === "nao_participa"
    ) {
      problemas.push(
        "Nao participante na competencia."
      );
    } else {
      const categoria = categoriasPorId.get(
        encontrados[0].categoriaId
      );

      if (
        normalizar(categoria.nome) !==
        normalizar(registro.segmento)
      ) {
        problemas.push(
          "Segmento diverge da categoria historica."
        );
      }
    }

    if (problemas.length) {
      erros.push({
        linha: registro.linha,
        problemas,
      });
    } else {
      aprovados++;
    }
  }

  return {
    total: registros.length,
    aprovados,
    bloqueados: erros.length,
    erros,
    somenteLeitura: true,
    podeGravar: false,
    gravacaoExecutada: false,
  };
}

module.exports = { validarCategoriasHistoricas };
