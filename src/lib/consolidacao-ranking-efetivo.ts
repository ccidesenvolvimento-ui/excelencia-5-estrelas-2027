/**
 * Consolidação efetiva por período.
 *
 * Reutiliza o motor puro existente.
 * Não comprova cobertura global, elegibilidade oficial
 * ou autorização para premiações.
 */

import {
  avaliarComNotas,
  categorias,
  estrelas,
  mesesPeriodo,
  notasEfetivas,
  type Categoria,
  type Notas,
  type NotasRastreaveis,
  type Periodo,
  type Pessoa,
} from "./calculo-ranking";

import type {
  BaseRankingAutorizada
} from "../server/consulta-ranking-efetivo";

export type CompetenciaConsolidada = {
  mes: number;
  competencia: string;
  notas: NotasRastreaveis;
  score: number | null;
};

export type LinhaConsolidada = {
  id: string;
  nome: string;
  matricula: string;
  filialId: string;
  categoria: Categoria;
  periodo: Periodo;
  competencias: CompetenciaConsolidada[];
  mediasPilares: Notas;
  score: number | null;
  status: "Elegível" | "Inelegível" | "Pendente";
  faltantes: string[];
  mesesEsperados: number;
  mesesCompletos: number;
  posicao: null;
};

export type ConsolidacaoRanking = {
  escopo: "filiais-autorizadas";
  rankingOficial: false;
  periodo: Periodo;
  mes: number;
  linhas: LinhaConsolidada[];
  filiais?: BaseRankingAutorizada["filiais"];
  avisos: string[];
};

const PERIODOS: readonly Periodo[] = [
  "mensal",
  "ciclo1",
  "ciclo2",
  "ciclo3",
  "anual"
];

const COMPETENCIA = /^2027-(0[1-9]|1[0-2])-01$/;

function competenciaDoMes(mes: number) {
  return `2027-${String(mes + 1).padStart(2, "0")}-01`;
}

export function consolidarRankingEfetivo(
  base: BaseRankingAutorizada,
  periodo: Periodo,
  mes: number
): ConsolidacaoRanking {

  if (
    base.escopo !== "filiais-autorizadas" ||
    base.rankingOficial !== false
  ) {
    throw new Error("Escopo de consolidação inválido");
  }

  if (!PERIODOS.includes(periodo)) {
    throw new Error("Período inválido");
  }

  if (
    !Number.isInteger(mes) ||
    mes < 0 ||
    mes > 11
  ) {
    throw new Error("Competência inválida");
  }

  const ids = new Set<string>();

  for (const c of base.colaboradores) {

    if (!c.id || ids.has(c.id)) {
      throw new Error("Colaborador duplicado ou inválido");
    }

    ids.add(c.id);
  }

  const nomesCategorias = new Map(
    base.categorias.map(c => [c.id, c.nome])
  );

  const mapa = new Map<
    string,
    Map<number, NotasRastreaveis>
  >();

  for (const item of base.registros) {

    if (!ids.has(item.colaboradorId)) {
      throw new Error("Registro fora do escopo autorizado");
    }

    if (
      !COMPETENCIA.test(item.competencia) ||
      !estrelas.includes(item.estrela)
    ) {
      throw new Error("Competência ou pilar inválido");
    }

    const r = item.registro;

    if (
      !r ||
      typeof r.id !== "string" ||
      !r.id ||
      typeof r.ajustada !== "boolean" ||
      ![r.original, r.efetiva].every(
        n => Number.isFinite(n) && n >= 0 && n <= 100
      ) ||
      (!r.ajustada && r.original !== r.efetiva)
    ) {
      throw new Error("Nota rastreável inválida");
    }

    if (
      item.estrela === "seguranca" &&
      (
        r.ajustada ||
        ![0, 100].includes(r.efetiva) ||
        r.original !== r.efetiva
      )
    ) {
      throw new Error("Nota de Segurança inválida");
    }

    const indice = Number(
      item.competencia.slice(5, 7)
    ) - 1;

    const porPessoa = mapa.get(item.colaboradorId)
      ?? new Map<number, NotasRastreaveis>();

    const porMes = porPessoa.get(indice) ?? {};

    if (porMes[item.estrela] !== undefined) {
      throw new Error("Nota duplicada na consolidação");
    }

    porMes[item.estrela] = {...r};

    porPessoa.set(indice, porMes);

    mapa.set(item.colaboradorId, porPessoa);
  }

  const linhas: LinhaConsolidada[] = [];
  const avisos = [...base.alertas];

  for (const c of base.colaboradores) {

    // Preserva a política provisória da projeção mensal.
    // Admissão, desligamentos históricos e férias serão
    // tratados antes da classificação oficial.

    if (
      !c.participa_programa ||
      c.desligado_manual ||
      c.desligado_em
    ) {
      continue;
    }

    const nomeCategoria = c.categoria_id === null
      ? null
      : nomesCategorias.get(c.categoria_id);

    if (
      !nomeCategoria ||
      !categorias.includes(nomeCategoria as Categoria) ||
      !c.filial_id ||
      !c.nome?.trim() ||
      !c.matricula?.trim()
    ) {
      avisos.push(
        "Colaborador com cadastro insuficiente excluído: " +
        c.id
      );

      continue;
    }

    const categoria = nomeCategoria as Categoria;

    if (
      periodo === "mensal" &&
      categoria === "Sucro" &&
      (mes < 2 || mes > 10)
    ) {
      continue;
    }

    const pessoa: Pessoa = {
      id: c.id,
      nome: c.nome,
      matricula: c.matricula,
      empresa: c.empresa_id,
      filial: c.filial_id,
      categoria,
      funcao: c.funcao ?? "",
      situacao: "Ativo",
      tipo: categoria === "Operadores de Máquinas e Tratores"
        ? "Operador"
        : "Motorista",
      dataAdmissao: null
    };

    const porPessoa = mapa.get(c.id);

    const obterNotas = (_p: Pessoa, indice: number) =>
      notasEfetivas(porPessoa?.get(indice) ?? {});

    const avaliacao = avaliarComNotas(
      pessoa,
      periodo,
      mes,
      obterNotas
    );

    const indices = mesesPeriodo(
      categoria,
      periodo,
      mes
    );

    const competencias = indices.map(
      (indice, i): CompetenciaConsolidada => ({
        mes: indice,
        competencia: competenciaDoMes(indice),
        notas: porPessoa?.get(indice) ?? {},
        score: avaliacao.mensais[i]
      })
    );

    linhas.push({
      id: c.id,
      nome: c.nome,
      matricula: c.matricula,
      filialId: c.filial_id,
      categoria,
      periodo,
      competencias,
      mediasPilares: avaliacao.notas,
      score: avaliacao.score,
      status: avaliacao.status,
      faltantes: avaliacao.faltantes,
      mesesEsperados: indices.length,
      mesesCompletos: competencias.filter(
        c => c.score !== null
      ).length,
      posicao: null
    });
  }

  linhas.sort((a, b) =>
    a.nome.localeCompare(b.nome, "pt-BR") ||
    a.matricula.localeCompare(b.matricula, "pt-BR") ||
    a.id.localeCompare(b.id)
  );

  avisos.push(
    "Consolidação provisória baseada na categoria e no cadastro atuais."
  );

  avisos.push(
    "Férias, admissões, desligamentos históricos e fechamento de Segurança ainda não homologados."
  );

  avisos.push(
    "Competências incompletas permanecem pendentes."
  );

  avisos.push(
    "Sem posições oficiais: cobertura global ainda não comprovada."
  );

  return {
    escopo: "filiais-autorizadas",
    rankingOficial: false,
    periodo,
    mes,
    linhas,
    avisos,
    filiais: base.filiais
  };
}
