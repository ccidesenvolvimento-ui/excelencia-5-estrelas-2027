"use strict";

const {
  proporClassificacao,
  validarCompetencia,
  CATEGORIAS
} = require("./decisao-classificacao-piloto.cjs");

function competenciaAnterior(competencia) {

  validarCompetencia(competencia);

  const data = new Date(
    `${competencia}T00:00:00.000Z`
  );

  data.setUTCMonth(data.getUTCMonth() - 1);

  return data.toISOString().slice(0, 10);
}

function planejarHistoricoClassificacao({
  colaborador,
  decisao,
  competenciaInicio,
  motivo,
  historico,
  notas,
  historicoCompleto,
  notasCompletas
}) {

  if (
    historicoCompleto !== true ||
    notasCompletas !== true
  ) {
    throw new Error("Fontes historicas incompletas.");
  }

  if (
    !Array.isArray(historico) ||
    !Array.isArray(notas)
  ) {
    throw new Error("Fontes historicas invalidas.");
  }

  const proposta = proporClassificacao({
    colaborador,
    decisao,
    competenciaInicio,
    motivo
  });

  const inicio = proposta.competenciaInicio;

  const ids = new Set();

  const periodos = historico.map(item => {

    if (
      !item ||
      item.colaborador_id !== colaborador.id ||
      typeof item.id !== "string" ||
      !item.id.trim() ||
      ids.has(item.id)
    ) {
      throw new Error("Registro historico invalido ou duplicado.");
    }

    ids.add(item.id);

    validarCompetencia(item.competencia_inicio);

    if (item.competencia_fim !== null) {

      validarCompetencia(item.competencia_fim);

      if (
        item.competencia_fim <
        item.competencia_inicio
      ) {
        throw new Error("Periodo historico invalido.");
      }

    }

    if (
      !["manual", "automatica", "nao_participa"]
        .includes(item.origem)
    ) {
      throw new Error("Origem historica invalida.");
    }

    if (item.origem === "nao_participa") {

      if (item.categoria_id !== null) {
        throw new Error("Historico de nao participante invalido.");
      }

    } else if (!CATEGORIAS.includes(item.categoria_id)) {

      throw new Error("Categoria historica invalida.");

    }

    return { ...item };

  }).sort(
    (a, b) => a.competencia_inicio.localeCompare(
      b.competencia_inicio
    )
  );

  for (let i = 1; i < periodos.length; i++) {

    const anterior = periodos[i - 1];
    const atual = periodos[i];

    if (
      anterior.competencia_fim === null ||
      anterior.competencia_fim >=
        atual.competencia_inicio
    ) {
      throw new Error("Sobreposicao de periodos historicos.");
    }

    if (
      anterior.competencia_fim !==
      competenciaAnterior(atual.competencia_inicio)
    ) {
      throw new Error("Lacuna entre periodos historicos.");
    }

  }

  for (const nota of notas) {

    if (
      !nota ||
      nota.colaborador_id !== colaborador.id
    ) {
      throw new Error("Nota externa ao colaborador.");
    }

    validarCompetencia(nota.competencia);

  }

  const ultimo = periodos.at(-1) ?? null;

  if (!ultimo) {

    if (
      colaborador.categorizacao_status !== "pendente" ||
      colaborador.categoria_id !== null ||
      colaborador.participa_programa !== false
    ) {
      throw new Error("Cadastro classificado sem historico.");
    }

    if (notas.length > 0) {
      throw new Error("Notas existentes sem historico de categoria.");
    }

  } else {

    if (ultimo.competencia_fim !== null) {
      throw new Error("Historico sem vigencia aberta.");
    }

    if (
      colaborador.categoria_id !== ultimo.categoria_id ||
      colaborador.categorizacao_status !== ultimo.origem ||
      colaborador.participa_programa !==
        (ultimo.origem !== "nao_participa")
    ) {
      throw new Error("Cadastro diverge do historico vigente.");
    }

    if (inicio < ultimo.competencia_inicio) {
      throw new Error("Alteracao retroativa nao permitida.");
    }

    for (const nota of notas) {

      const vigencias = periodos.filter(p =>
        p.competencia_inicio <= nota.competencia &&
        (
          p.competencia_fim === null ||
          p.competencia_fim >= nota.competencia
        )
      );

      if (
        vigencias.length !== 1 ||
        vigencias[0].categoria_id === null
      ) {
        throw new Error("Nota existente sem vigencia participante.");
      }

    }

    if (
      ultimo.categoria_id === proposta.categoriaId &&
      ultimo.origem === proposta.categorizacaoStatus
    ) {

      return Object.freeze({
        estado: "sem_alteracao",
        colaboradorId: colaborador.id,
        encerrar: null,
        inserir: null,
        atualizarCadastro: null,
        gravacaoAutorizada: false,
        gravacaoExecutada: false
      });

    }

    if (inicio === ultimo.competencia_inicio) {
      throw new Error("Alteracao na mesma competencia inicial.");
    }

  }

  if (
    notas.some(nota => nota.competencia >= inicio)
  ) {
    throw new Error("Competencia afetada possui notas existentes.");
  }

  const encerrar = ultimo
    ? Object.freeze({
        id: ultimo.id,
        competencia_fim: competenciaAnterior(inicio)
      })
    : null;

  const inserir = Object.freeze({
    colaborador_id: colaborador.id,
    categoria_id: proposta.categoriaId,
    origem: proposta.categorizacaoStatus,
    competencia_inicio: inicio,
    competencia_fim: null,
    motivo: proposta.motivo
  });

  const atualizarCadastro = Object.freeze({
    categoria_id: proposta.categoriaId,
    participa_programa: proposta.participaPrograma,
    categorizacao_status: proposta.categorizacaoStatus
  });

  return Object.freeze({
    estado: "planejada",
    colaboradorId: colaborador.id,
    encerrar,
    inserir,
    atualizarCadastro,
    exigeRevalidacaoTransacional: true,
    exigeAuditoria: true,
    gravacaoAutorizada: false,
    gravacaoExecutada: false
  });

}

module.exports = {
  competenciaAnterior,
  planejarHistoricoClassificacao
};
