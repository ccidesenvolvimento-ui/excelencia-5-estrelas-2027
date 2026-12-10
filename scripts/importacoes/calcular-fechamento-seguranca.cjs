"use strict";

// Motor puro para homologacao.
// Os fechamentos recebidos deverao ser comprovados
// por registros persistidos pelo servidor.
// Este modulo nao autentica usuarios nem grava notas.

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const COMPETENCIA =
  /^2027-(0[1-9]|1[0-2])-01$/;

function calcularFechamentoSeguranca({
  empresaId,
  filialId,
  competencia,
  participantes,
  fontes
}) {

  if (
    !UUID.test(empresaId) ||
    !UUID.test(filialId) ||
    !COMPETENCIA.test(competencia) ||
    !Array.isArray(participantes) ||
    participantes.length === 0 ||
    !Array.isArray(fontes)
  ) {

    throw new Error(
      "Contexto de fechamento inválido"
    );

  }

  const ids = new Set();

  for (const pessoa of participantes) {

    if (
      !UUID.test(pessoa.colaboradorId) ||
      ids.has(pessoa.colaboradorId)
    ) {

      throw new Error(
        "Participante inválido ou duplicado"
      );

    }

    ids.add(pessoa.colaboradorId);

  }

  const porTipo = new Map();
  const importacoes = new Set();

  for (const fonte of fontes) {

    if (
      !fonte ||
      !["acidentes", "advertencias"]
        .includes(fonte.tipo) ||
      porTipo.has(fonte.tipo) ||
      fonte.empresaId !== empresaId ||
      fonte.filialId !== filialId ||
      fonte.competencia !== competencia ||
      fonte.fechada !== true ||
      !UUID.test(fonte.importacaoId) ||
      importacoes.has(fonte.importacaoId) ||
      !/^[a-f0-9]{64}$/.test(fonte.sha256) ||
      !Array.isArray(fonte.registros)
    ) {

      throw new Error(
        "Fonte de Segurança inconsistente"
      );

    }

    importacoes.add(fonte.importacaoId);

    const tipoEsperado =
      fonte.tipo === "acidentes"
        ? "acidente"
        : "advertencia";

    for (const registro of fonte.registros) {

      if (
        !ids.has(registro.colaboradorId) ||
        registro.empresaId !== empresaId ||
        registro.filialId !== filialId ||
        registro.competencia !== competencia ||
        registro.tipo !== tipoEsperado ||
        typeof registro.descricao !== "string" ||
        !registro.descricao.trim()
      ) {

        throw new Error(
          "Ocorrência fora do fechamento autorizado"
        );

      }

    }

    porTipo.set(fonte.tipo, fonte);

  }

  if (
    !porTipo.has("acidentes") ||
    !porTipo.has("advertencias")
  ) {

    return {

      estado: "pendente",

      notas: [],

      fontesEncerradas: false,

      gravacaoExecutada: false,

      podeGravar: false

    };

  }

  const penalizados = new Set();

  for (const fonte of porTipo.values()) {

    for (const registro of fonte.registros) {

      penalizados.add(
        registro.colaboradorId
      );

    }

  }

  const notas = participantes.map(p => ({

    colaboradorId: p.colaboradorId,

    competencia,

    estrela: "seguranca",

    nota: penalizados.has(p.colaboradorId)
      ? 0
      : 100,

    origem: "seguranca_calculada"

  }));

  return {

    estado: "calculado",

    notas,

    fontesEncerradas: true,

    totalParticipantes: notas.length,

    totalPenalizados: notas.filter(
      n => n.nota === 0
    ).length,

    gravacaoExecutada: false,

    podeGravar: false

  };

}

module.exports = {
  calcularFechamentoSeguranca
};
