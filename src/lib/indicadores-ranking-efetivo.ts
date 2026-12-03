/**
 * Indicadores efetivos limitados às filiais autorizadas.
 *
 * Não atribuem posições oficiais, não consultam banco
 * diretamente e não utilizam dados demonstrativos.
 */

import {
  categorias,
  meses,
  type Categoria,
  type Periodo
} from "./calculo-ranking";

import {
  consolidarRankingEfetivo,
  type LinhaConsolidada,
  type ConsolidacaoRanking
} from "./consolidacao-ranking-efetivo";

import type {
  BaseRankingAutorizada
} from "../server/consulta-ranking-efetivo";

export type FiltrosIndicadores = {
  categoria?: Categoria;
  filialId?: string;
};

export type MediaSegmentoEfetiva = {
  nome: Categoria;
  media: number | null;
  participantes: number;
  avaliados: number;
  pendentes: number;
  inelegiveis: number;
};

export type EvolucaoMensalEfetiva = {
  mes: number;
  rotulo: string;
  media: number | null;
  avaliados: number;
  participantes: number;
};

export type IndicadoresRankingEfetivo = {
  escopo: "filiais-autorizadas";
  rankingOficial: false;
  periodo: Periodo;
  mes: number;
  filtros: FiltrosIndicadores;
  resumo: {
    participantes: number;
    avaliados: number;
    elegiveis: number;
    inelegiveis: number;
    pendentes: number;
    media: number | null;
  };
  segmentos: MediaSegmentoEfetiva[];
  evolucaoMensal: EvolucaoMensalEfetiva[];
  avisos: string[];
};

function arredondar(valor: number): number {
  return Math.round(valor * 100) / 100;
}

export function mediaEfetiva(
  linhas: readonly Pick<
    LinhaConsolidada,
    "score" | "status"
  >[]
): number | null {

  const scores: number[] = [];

  for (const linha of linhas) {

    if (
      !["Elegível", "Inelegível", "Pendente"]
        .includes(linha.status)
    ) {
      throw new Error("Situação inválida no indicador");
    }

    if (linha.status === "Pendente") {

      if (linha.score !== null) {
        throw new Error("Avaliação pendente inconsistente");
      }

      continue;
    }

    if (
      typeof linha.score !== "number" ||
      !Number.isFinite(linha.score) ||
      linha.score < 0 ||
      linha.score > 100
    ) {
      throw new Error("Score inválido no indicador");
    }

    scores.push(linha.score);
  }

  if (!scores.length) return null;

  return arredondar(
    scores.reduce((s, n) => s + n, 0) /
    scores.length
  );
}

function filtrarLinhas(
  consolidacao: ConsolidacaoRanking,
  filtros: FiltrosIndicadores
): LinhaConsolidada[] {

  if (
    consolidacao.escopo !== "filiais-autorizadas" ||
    consolidacao.rankingOficial !== false ||
    consolidacao.linhas.some(l => l.posicao !== null)
  ) {
    throw new Error("Escopo de indicadores inválido");
  }

  if (
    filtros.categoria !== undefined &&
    !categorias.includes(filtros.categoria)
  ) {
    throw new Error("Segmento inválido");
  }

  return consolidacao.linhas.filter(l =>

    (
      filtros.categoria === undefined ||
      l.categoria === filtros.categoria
    ) &&

    (
      filtros.filialId === undefined ||
      l.filialId === filtros.filialId
    )
  );
}

function resumir(linhas: readonly LinhaConsolidada[]) {

  return {
    participantes: linhas.length,

    avaliados: linhas.filter(
      l => l.score !== null
    ).length,

    elegiveis: linhas.filter(
      l => l.status === "Elegível"
    ).length,

    inelegiveis: linhas.filter(
      l => l.status === "Inelegível"
    ).length,

    pendentes: linhas.filter(
      l => l.status === "Pendente"
    ).length,

    media: mediaEfetiva(linhas)
  };
}

export function mediasPorSegmentoEfetivas(
  consolidacao: ConsolidacaoRanking,
  filtros: FiltrosIndicadores = {}
): MediaSegmentoEfetiva[] {

  const linhas = filtrarLinhas(
    consolidacao,
    filtros
  );

  return categorias

    .filter(c =>
      filtros.categoria === undefined ||
      c === filtros.categoria
    )

    .map((nome): MediaSegmentoEfetiva => {

      const resumo = resumir(
        linhas.filter(l => l.categoria === nome)
      );

      return {
        nome,
        media: resumo.media,
        participantes: resumo.participantes,
        avaliados: resumo.avaliados,
        pendentes: resumo.pendentes,
        inelegiveis: resumo.inelegiveis
      };
    })

    .sort((a, b) => {

      if (a.media === null && b.media === null) {
        return 0;
      }

      if (a.media === null) return 1;
      if (b.media === null) return -1;

      return b.media - a.media;
    });
}

export function gerarIndicadoresEfetivos(
  base: BaseRankingAutorizada,
  periodo: Periodo,
  mes: number,
  filtros: FiltrosIndicadores = {}
): IndicadoresRankingEfetivo {

  const consolidacao =
    consolidarRankingEfetivo(base, periodo, mes);

  const linhas = filtrarLinhas(
    consolidacao,
    filtros
  );

  // A série mensal não recebe os filtros da tela.
  // A autorização e o escopo da base permanecem
  // obrigatórios em todas as competências.

  const evolucaoMensal = meses.map(
    (rotulo, indice): EvolucaoMensalEfetiva => {

      const mensal =
        periodo === "mensal" && indice === mes
          ? consolidacao
          : consolidarRankingEfetivo(
              base,
              "mensal",
              indice
            );

      const resumo = resumir(mensal.linhas);

      return {
        mes: indice,
        rotulo,
        media: resumo.media,
        avaliados: resumo.avaliados,
        participantes: resumo.participantes
      };
    }
  );

  return {
    escopo: "filiais-autorizadas",
    rankingOficial: false,
    periodo,
    mes,
    filtros: {...filtros},

    resumo: resumir(linhas),

    segmentos: mediasPorSegmentoEfetivas(
      consolidacao,
      filtros
    ),

    evolucaoMensal,

    avisos: [
      ...consolidacao.avisos,
      "Indicadores limitados às filiais autorizadas.",
      "A evolução mensal não acompanha os filtros da tela.",
      "Avaliações inelegíveis completas participam das médias."
    ]
  };
}
