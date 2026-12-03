/**
 * Classificação candidata para homologação.
 *
 * Este módulo é puro e não comprova cobertura corporativa.
 * As posições produzidas são exclusivamente provisórias.
 * Não deve ser conectado à publicação oficial sem
 * validação independente da população e das regras.
 */

import {
  categorias,
  compararRanking,
  type Avaliacao,
  type Categoria,
  type Periodo,
  type Pessoa
} from "./calculo-ranking";

import type {
  ConsolidacaoRanking,
  LinhaConsolidada
} from "./consolidacao-ranking-efetivo";

export type IdentidadeClassificacao = {
  id: string;
  empresaId: string;
  dataAdmissao: string;
};

export type LinhaClassificada = LinhaConsolidada & {
  posicaoProvisoria: number | null;
};

export type ClassificacaoCandidata = {
  escopo: "homologacao-nao-oficial";
  rankingOficial: false;
  periodo: Periodo;
  mes: number;
  linhas: LinhaClassificada[];
  avisos: string[];
};

function dataValida(data: string): boolean {

  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    return false;
  }

  const valor = new Date(data + "T00:00:00Z");

  return Number.isFinite(valor.getTime()) &&
    valor.toISOString().slice(0, 10) === data;
}

export function classificarParaHomologacao(
  consolidacao: ConsolidacaoRanking,
  identidades: readonly IdentidadeClassificacao[]
): ClassificacaoCandidata {

  if (
    consolidacao.escopo !== "filiais-autorizadas" ||
    consolidacao.rankingOficial !== false
  ) {
    throw new Error("Escopo de classificação inválido");
  }

  const mapa = new Map<string, IdentidadeClassificacao>();

  for (const identidade of identidades) {

    if (
      !identidade.id ||
      !identidade.empresaId ||
      mapa.has(identidade.id) ||
      !dataValida(identidade.dataAdmissao)
    ) {
      throw new Error("Identidade ou admissão inválida");
    }

    mapa.set(identidade.id, identidade);
  }

  const ids = new Set<string>();

  const candidatos = consolidacao.linhas.map(linha => {

    if (
      ids.has(linha.id) ||
      !categorias.includes(linha.categoria) ||
      linha.posicao !== null ||
      linha.periodo !== consolidacao.periodo
    ) {
      throw new Error("Linha de classificação inválida");
    }

    ids.add(linha.id);

    if (
      !["Elegível", "Inelegível", "Pendente"]
        .includes(linha.status) ||
      (
        linha.score !== null &&
        (
          !Number.isFinite(linha.score) ||
          linha.score < 0 ||
          linha.score > 100
        )
      )
    ) {
      throw new Error("Score ou situação inválida");
    }

    const identidade = mapa.get(linha.id);

    if (!identidade) {
      throw new Error("Identidade de classificação ausente");
    }

    if (
      (linha.status === "Pendente" && linha.score !== null) ||
      (linha.status !== "Pendente" && linha.score === null) ||
      (
        linha.status !== "Pendente" &&
        linha.mesesCompletos !== linha.mesesEsperados
      )
    ) {
      throw new Error("Avaliação incompleta ou inconsistente");
    }

    const pessoa: Pessoa = {
      id: linha.id,
      nome: linha.nome,
      matricula: linha.matricula,
      empresa: identidade.empresaId,
      filial: linha.filialId,
      categoria: linha.categoria,
      funcao: "",
      situacao: "Ativo",
      tipo: linha.categoria === "Operadores de Máquinas e Tratores"
        ? "Operador"
        : "Motorista",
      dataAdmissao: identidade.dataAdmissao
    };

    const avaliacao: Avaliacao = {
      pessoa,
      notas: linha.mediasPilares,
      score: linha.score,
      status: linha.status,
      posicao: null,
      faltantes: linha.faltantes,
      mensais: linha.competencias.map(c => c.score)
    };

    return { linha, avaliacao };
  });

  const linhas: LinhaClassificada[] = [];

  for (const categoria of categorias) {

    const grupo = candidatos
      .filter(c => c.linha.categoria === categoria)
      .sort((a, b) =>
        compararRanking(a.avaliacao, b.avaliacao)
      );

    let posicao = 0;

    for (const candidato of grupo) {

      const elegivel =
        candidato.linha.status === "Elegível";

      linhas.push({
        ...candidato.linha,
        posicao: null,
        posicaoProvisoria: elegivel
          ? ++posicao
          : null
      });
    }
  }

  return {
    escopo: "homologacao-nao-oficial",
    rankingOficial: false,
    periodo: consolidacao.periodo,
    mes: consolidacao.mes,
    linhas,
    avisos: [
      ...consolidacao.avisos,
      "Posições provisórias da população fornecida.",
      "Cobertura global e regras oficiais ainda não comprovadas."
    ]
  };
}

export function filtrarClassificacao(
  classificacao: ClassificacaoCandidata,
  filtros: {
    categoria?: Categoria;
    filialId?: string;
    topN?: number;
  }
): LinhaClassificada[] {

  if (
    classificacao.rankingOficial !== false ||
    classificacao.escopo !== "homologacao-nao-oficial"
  ) {
    throw new Error("Classificação incompatível");
  }

  if (
    filtros.topN !== undefined &&
    (
      !Number.isSafeInteger(filtros.topN) ||
      filtros.topN < 1
    )
  ) {
    throw new Error("Top N inválido");
  }

  // Filtra depois da classificação.
  // Nunca recalcula as posições.

  return classificacao.linhas.filter(l =>

    (!filtros.categoria ||
      l.categoria === filtros.categoria) &&

    (!filtros.filialId ||
      l.filialId === filtros.filialId) &&

    (
      filtros.topN === undefined ||
      (
        l.posicaoProvisoria !== null &&
        l.posicaoProvisoria <= filtros.topN
      )
    )
  );
}
