"use strict";

const TIPOS = new Set([
  "produtividade",
  "dirigibilidade",
  "jornada",
  "treinamentos",
]);

function compararNotasExistentes(
  tipo,
  registros,
  notasExistentes,
  ajustes
) {
  if (
    !TIPOS.has(tipo) ||
    !Array.isArray(registros) ||
    !Array.isArray(notasExistentes) ||
    !Array.isArray(ajustes)
  ) {
    throw new Error("Parametros invalidos.");
  }

  const notasPorChave = new Map();
  const notasPorId = new Map();
  const notasAjustadas = new Set();
  const vistos = new Set();

  function chave(colaborador, competencia) {
    return JSON.stringify([colaborador, competencia, tipo]);
  }

  function notaValida(valor) {
    return (
      typeof valor === "number" &&
      Number.isFinite(valor) &&
      valor >= 0 &&
      valor <= 100 &&
      Math.abs(Math.round(valor * 100) -
        valor * 100) < 1e-7
    );
  }

  function fonteValida(fonte) {
    return fonte === "gobrax" ||
      fonte === "maxtrack" ||
      fonte === "idt";
  }

  for (const nota of notasExistentes) {
    if (
      !nota ||
      typeof nota.id !== "string" ||
      !nota.id ||
      typeof nota.colaborador_id !== "string" ||
      !nota.colaborador_id ||
      typeof nota.competencia !== "string" ||
      typeof nota.estrela !== "string" ||
      !notaValida(Number(nota.nota)) ||
      (nota.estrela === "dirigibilidade" &&
        !fonteValida(nota.fonte_dirigibilidade)) ||
      (nota.estrela !== "dirigibilidade" &&
        nota.fonte_dirigibilidade != null)
    ) {
      throw new Error("Catalogo de notas invalido.");
    }

    if (nota.estrela !== tipo) {
      throw new Error("Nota de outro pilar no catalogo.");
    }

    const k = chave(nota.colaborador_id, nota.competencia);

    if (notasPorChave.has(k) || notasPorId.has(nota.id)) {
      throw new Error("Nota existente duplicada.");
    }

    notasPorChave.set(k, nota);
    notasPorId.set(nota.id, nota);
  }

  for (const ajuste of ajustes) {
    const id = ajuste?.nota_mensal_id;

    if (
      typeof id !== "string" ||
      !id ||
      !notasPorId.has(id)
    ) {
      throw new Error("Historico de ajustes incompleto.");
    }

    notasAjustadas.add(id);
  }

  const resumo = {
    total: registros.length,
    novasPotenciais: 0,
    inalteradas: 0,
    conflitos: 0,
    protegidasPorAjuste: 0,
    erros: [],
    coberturaGlobalVerificada: false,
    podeGravar: false,
    gravacaoExecutada: false,
  };

  for (const registro of registros) {
    const problemas = [];

    if (
      !registro ||
      typeof registro.colaboradorId !== "string" ||
      !registro.colaboradorId ||
      !/^2027-(0[1-9]|1[0-2])-01$/.test(
        registro.competencia ?? ""
      ) ||
      !notaValida(registro.nota) ||
      (tipo === "dirigibilidade" &&
        !fonteValida(registro.fonteDirigibilidade)) ||
      (tipo !== "dirigibilidade" &&
        registro.fonteDirigibilidade != null)
    ) {
      problemas.push("Registro de nota invalido.");
    }

    const k = chave(
      registro?.colaboradorId,
      registro?.competencia
    );

    if (vistos.has(k)) {
      problemas.push("Nota repetida no lote.");
    }

    vistos.add(k);

    const existente = notasPorChave.get(k);

    if (existente && notasAjustadas.has(existente.id)) {
      problemas.push(
        "Nota protegida por ajuste administrativo."
      );
      resumo.protegidasPorAjuste++;
    } else if (existente) {
      const mesmoValor =
        Number(existente.nota) === registro.nota;

      const mesmaFonte =
        (existente.fonte_dirigibilidade ?? null) ===
        (registro.fonteDirigibilidade ?? null);

      if (!mesmoValor || !mesmaFonte) {
        problemas.push(
          "Nota existente divergente exige revisao."
        );
      }
    }

    if (problemas.length) {
      resumo.conflitos++;
      resumo.erros.push({
        colaboradorId: registro?.colaboradorId ?? null,
        competencia: registro?.competencia ?? null,
        problemas,
      });
    } else if (existente) {
      resumo.inalteradas++;
    } else {
      resumo.novasPotenciais++;
    }
  }

  if (
    resumo.novasPotenciais +
    resumo.inalteradas +
    resumo.conflitos !== resumo.total
  ) {
    throw new Error("Comparacao inconsistente.");
  }

  return resumo;
}

module.exports = { compararNotasExistentes };
