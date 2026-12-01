"use strict";

/**
 * Triagem RH0034 para o Programa Excelencia 5 Estrelas 2027.
 *
 * Regras aprovadas:
 * - Empilhadeira, Manobrista e Motorista Instrutor: nao participam
 * - Truck, Toco e Bitruck: categoria 6
 * - Operadores de maquinas e tratoristas: categoria 8
 * - Demais motoristas: dependem da operacao homologada
 *
 * Nao acessa banco e nao altera classificacoes existentes.
 */

function normalizar(valor) {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function resultado(situacao, categoriaId, motivo) {
  return Object.freeze({
    situacao,
    categoriaId,
    motivo,
    classificacaoDefinitiva: false,
    gravacaoAutorizada: false,
  });
}

function classificarParticipacaoRh0034(registro) {
  if (!registro || typeof registro !== "object") {
    throw new Error("Registro RH0034 invalido.");
  }

  const funcao = normalizar(registro.funcao);
  const cargo = normalizar(registro.cargo);

  if (!funcao && !cargo) {
    return resultado(
      "pendente",
      null,
      "Funcao e cargo nao informados"
    );
  }

  // Exclusoes especificas sempre precedem categorias gerais.
  if (
    /\bEMPILHADEIRA\b/.test(funcao) &&
    /\bOPERADOR\b/.test(funcao)
  ) {
    return resultado(
      "nao_participa",
      null,
      "Operador de empilhadeira excluido por regra aprovada"
    );
  }

  if (/\bMANOBRISTA\b/.test(funcao)) {
    return resultado(
      "nao_participa",
      null,
      "Manobrista excluido por regra aprovada"
    );
  }

  if (
    /\bMOTORISTA\b/.test(funcao) &&
    /\bINSTRUTOR\b/.test(funcao)
  ) {
    return resultado(
      "nao_participa",
      null,
      "Motorista instrutor excluido por regra aprovada"
    );
  }

  // Regras prioritarias independem da filial e da secao.
  if (
    /\bMOTORISTA\b/.test(funcao) &&
    /\b(TRUCK|TOCO|BITRUCK)\b/.test(funcao)
  ) {
    return resultado(
      "classificado",
      6,
      "Motorista Truck/Toco/Bitruck"
    );
  }

  if (
    /\bTRATORISTA\b/.test(funcao) ||
    (
      /\bOPERADOR\b/.test(funcao) &&
      /\b(MAQUINA|MAQUINAS|TRATOR|TRATORES)\b/.test(funcao)
    )
  ) {
    return resultado(
      "classificado",
      8,
      "Operador de maquinas ou tratorista"
    );
  }

  // Nao presumir que todo OPERACIONAL seja operador de maquinas.
  if (/\bMOTORISTA\b/.test(funcao)) {
    return resultado(
      "pendente",
      null,
      "Motorista depende de regra homologada por operacao"
    );
  }

  // Cargo MOTORISTA com funcao nao reconhecida exige revisao,
  // para evitar exclusoes acidentais.
  if (cargo === "MOTORISTA") {
    return resultado(
      "pendente",
      null,
      "Cargo Motorista com funcao nao reconhecida"
    );
  }

  // Outras funcoes de operador nao sao automaticamente categoria 8.
  if (
    /\bOPERADOR\b/.test(funcao) ||
    cargo === "OPERACIONAL"
  ) {
    return resultado(
      "pendente",
      null,
      "Funcao operacional sem enquadramento aprovado"
    );
  }

  return resultado(
    "nao_participa",
    null,
    "Funcao fora dos grupos reconhecidos para participacao"
  );
}

function resumirClassificacaoRh0034(registros) {
  if (!Array.isArray(registros)) {
    throw new Error("Lista RH0034 invalida.");
  }

  const resumo = {
    analisados: 0,
    naoParticipantes: 0,
    categoriaTruckToco: 0,
    categoriaOperadores: 0,
    pendentes: 0,
    gravacaoAutorizada: false,
  };

  for (const registro of registros) {
    const decisao = classificarParticipacaoRh0034(registro);
    resumo.analisados++;

    if (decisao.situacao === "nao_participa") {
      resumo.naoParticipantes++;
    } else if (decisao.categoriaId === 6) {
      resumo.categoriaTruckToco++;
    } else if (decisao.categoriaId === 8) {
      resumo.categoriaOperadores++;
    } else {
      resumo.pendentes++;
    }
  }

  return Object.freeze(resumo);
}

module.exports = {
  classificarParticipacaoRh0034,
  resumirClassificacaoRh0034,
};
