"use strict";

const {
  classificarParticipacaoRh0034
} = require("./classificar-participacao.cjs");

const CATEGORIAS = Object.freeze([
  1, 2, 3, 4, 5, 6, 7, 8
]);

function validarCompetencia(valor) {

  if (
    typeof valor !== "string" ||
    !/^2027-(0[1-9]|1[0-2])-01$/.test(valor)
  ) {
    throw new Error("Competencia invalida para o programa 2027.");
  }

  return valor;
}

function proporClassificacao({
  colaborador,
  decisao,
  competenciaInicio,
  motivo
}) {

  if (!colaborador || typeof colaborador !== "object") {
    throw new Error("Colaborador invalido.");
  }

  if (
    typeof colaborador.id !== "string" ||
    !colaborador.id.trim()
  ) {
    throw new Error("Identificador invalido.");
  }

  if (
    ![
      "pendente",
      "automatica",
      "manual",
      "nao_participa"
    ].includes(colaborador.categorizacao_status)
  ) {
    throw new Error("Estado cadastral invalido.");
  }

  const inicio = validarCompetencia(competenciaInicio);

  if (!decisao || typeof decisao !== "object") {
    throw new Error("Decisao invalida.");
  }

  if (
    !["automatica", "manual", "nao_participa"]
      .includes(decisao.tipo)
  ) {
    throw new Error("Tipo de classificacao invalido.");
  }

  const justificativa =
    typeof motivo === "string" ? motivo.trim() : "";

  if (
    justificativa.length < 10 ||
    justificativa.length > 500 ||
    justificativa.includes("\0")
  ) {
    throw new Error("Justificativa deve conter de 10 a 500 caracteres.");
  }

  const triagem = classificarParticipacaoRh0034({
    funcao: colaborador.funcao,
    cargo: colaborador.cargo
  });

  let categoriaId = null;
  let participa = false;
  let status = decisao.tipo;

  if (
    colaborador.categorizacao_status === "manual" &&
    decisao.tipo === "automatica"
  ) {
    throw new Error(
      "Classificacao manual nao pode ser substituida automaticamente."
    );
  }

  if (decisao.tipo === "nao_participa") {

    if (triagem.situacao === "classificado") {
      throw new Error(
        "Exclusao contradiz regra prioritaria homologada."
      );
    }

    if (decisao.categoriaId !== null) {
      throw new Error("Nao participante nao pode possuir categoria.");
    }

  } else {

    if (!CATEGORIAS.includes(decisao.categoriaId)) {
      throw new Error("Categoria invalida.");
    }

    if (
      triagem.situacao === "nao_participa" &&
      triagem.motivo.includes("regra aprovada")
    ) {
      throw new Error(
        "Funcao excluida por regra obrigatoria de participacao."
      );
    }

    if (
      triagem.situacao === "classificado" &&
      decisao.categoriaId !== triagem.categoriaId
    ) {
      throw new Error(
        "Categoria contradiz regra prioritaria homologada."
      );
    }

    if (decisao.tipo === "automatica") {

      if (
        triagem.situacao !== "classificado" ||
        triagem.categoriaId !== decisao.categoriaId
      ) {
        throw new Error("Regra automatica nao comprovada.");
      }

    }

    categoriaId = decisao.categoriaId;
    participa = true;
  }

  return Object.freeze({
    colaboradorId: colaborador.id,
    categoriaId,
    participaPrograma: participa,
    categorizacaoStatus: status,
    competenciaInicio: inicio,
    motivo: justificativa,
    sugestao: triagem,
    exigeValidacaoServidor: true,
    exigeAutorizacaoAdministrativa: true,
    exigeValidacaoHistorica: true,
    gravacaoAutorizada: false,
    gravacaoExecutada: false
  });

}

module.exports = {
  CATEGORIAS,
  validarCompetencia,
  proporClassificacao
};
