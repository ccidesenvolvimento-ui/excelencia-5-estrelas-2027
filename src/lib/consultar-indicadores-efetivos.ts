import {
  categorias,
  periodos,
  meses,
  type Categoria,
  type Periodo
} from "./calculo-ranking";

import type {
  IndicadoresRankingEfetivo
} from "./indicadores-ranking-efetivo";

import type {
  FilialRanking
} from "./identificacao-filiais-ranking";

export type ConsultaIndicadores = {
  periodo: Periodo;
  mes: number;
  categoria?: Categoria;
  filialId?: string;
};

export type RespostaIndicadores =
  IndicadoresRankingEfetivo & {
    filiais: FilialRanking[];
  };

function contagem(v: unknown): v is number {

  return typeof v === "number" &&
    Number.isSafeInteger(v) &&
    v >= 0;
}

function mediaValida(
  media: unknown,
  avaliados: number
): boolean {

  return avaliados === 0

    ? media === null

    : typeof media === "number" &&
      Number.isFinite(media) &&
      media >= 0 &&
      media <= 100;
}

export function validarRespostaIndicadores(
  dados: RespostaIndicadores,
  pedido: ConsultaIndicadores
): RespostaIndicadores {

  if (
    !dados ||
    dados.escopo !== "filiais-autorizadas" ||
    dados.rankingOficial !== false ||
    dados.periodo !== pedido.periodo ||
    dados.mes !== pedido.mes ||
    !dados.filtros ||
    dados.filtros.categoria !== pedido.categoria ||
    dados.filtros.filialId !== pedido.filialId ||
    !dados.resumo ||
    !Array.isArray(dados.segmentos) ||
    !Array.isArray(dados.evolucaoMensal) ||
    !Array.isArray(dados.filiais) ||
    !Array.isArray(dados.avisos) ||
    !dados.avisos.every(a => typeof a === "string")
  ) {
    throw new Error("Resposta de indicadores inconsistente.");
  }

  const r = dados.resumo;

  if (
    ![
      r.participantes,
      r.avaliados,
      r.elegiveis,
      r.inelegiveis,
      r.pendentes
    ].every(contagem) ||
    r.avaliados !== r.elegiveis + r.inelegiveis ||
    r.participantes !== r.avaliados + r.pendentes ||
    !mediaValida(r.media,r.avaliados)
  ) {
    throw new Error("Resumo de indicadores inconsistente.");
  }

  const esperados = pedido.categoria
    ? [pedido.categoria]
    : categorias;

  const nomes = new Set<string>();

  let participantes = 0;
  let avaliados = 0;
  let pendentes = 0;
  let inelegiveis = 0;

  for (const s of dados.segmentos) {

    if (
      !s ||
      !esperados.includes(s.nome) ||
      nomes.has(s.nome) ||
      ![
        s.participantes,
        s.avaliados,
        s.pendentes,
        s.inelegiveis
      ].every(contagem) ||
      s.participantes !== s.avaliados + s.pendentes ||
      s.inelegiveis > s.avaliados ||
      !mediaValida(s.media,s.avaliados)
    ) {
      throw new Error("Segmentos inconsistentes.");
    }

    nomes.add(s.nome);

    participantes += s.participantes;
    avaliados += s.avaliados;
    pendentes += s.pendentes;
    inelegiveis += s.inelegiveis;
  }

  if (
    nomes.size !== esperados.length ||
    participantes !== r.participantes ||
    avaliados !== r.avaliados ||
    pendentes !== r.pendentes ||
    inelegiveis !== r.inelegiveis
  ) {
    throw new Error("Totais dos segmentos inconsistentes.");
  }

  for (let i=1;i<dados.segmentos.length;i++) {

    const anterior=dados.segmentos[i-1].media;
    const atual=dados.segmentos[i].media;

    if (
      atual!==null &&
      (anterior===null || atual>anterior)
    ) {
      throw new Error("Ordenação dos segmentos inconsistente.");
    }
  }

  if (
    dados.evolucaoMensal.length !== 12 ||
    dados.evolucaoMensal.some((m,i) =>
      !m ||
      m.mes !== i ||
      m.rotulo !== meses[i] ||
      !contagem(m.participantes) ||
      !contagem(m.avaliados) ||
      m.avaliados > m.participantes ||
      !mediaValida(m.media,m.avaliados)
    )
  ) {
    throw new Error("Evolução mensal inconsistente.");
  }

  const ids=new Set<string>();

  for(const f of dados.filiais){

    if(
      !f ||
      typeof f.id!=="string" ||
      !f.id ||
      typeof f.nome!=="string" ||
      !f.nome.trim() ||
      ids.has(f.id)
    ){
      throw new Error("Cadastro de filiais inconsistente.");
    }

    ids.add(f.id);
  }

  if(pedido.filialId && !ids.has(pedido.filialId)){
    throw new Error("Filial selecionada indisponível.");
  }

  // A resposta agregada nao deve conter
  // os campos nominais da API de ranking.

  for(const campo of [
    "linhas",
    "colaboradores",
    "registros",
    "diagnostico",
    "seguranca",
    "matriz"
  ]){

    if(campo in dados){
      throw new Error("Resposta nominal indevida.");
    }
  }

  return dados;
}

export async function consultarIndicadoresEfetivos(
  base: string,
  pedido: ConsultaIndicadores,
  signal?: AbortSignal,
  consultar: typeof fetch = fetch
): Promise<RespostaIndicadores> {

  if (
    !periodos.some(p=>p.id===pedido.periodo) ||
    !Number.isInteger(pedido.mes) ||
    pedido.mes<0 ||
    pedido.mes>11 ||
    (
      pedido.categoria!==undefined &&
      !categorias.includes(pedido.categoria)
    ) ||
    (
      pedido.filialId!==undefined &&
      (!pedido.filialId || pedido.filialId.length>100)
    )
  ) {
    throw new Error("Filtros de indicadores inválidos.");
  }

  const parametros=new URLSearchParams({
    finalidade:"indicadores",
    periodo:pedido.periodo,
    mes:String(pedido.mes)
  });

  if(pedido.categoria){
    parametros.set("categoria",pedido.categoria);
  }

  if(pedido.filialId){
    parametros.set("filial",pedido.filialId);
  }

  const r=await consultar(
    `${base}/api/ranking-efetivo?${parametros}`,
    {
      method:"GET",
      cache:"no-store",
      credentials:"same-origin",
      redirect:"error",
      signal
    }
  );

  if(r.status===401){
    throw new Error("Sua sessão expirou. Entre novamente.");
  }

  if(r.status===403){
    throw new Error("Acesso à visão geral não autorizado.");
  }

  if(!r.ok){
    throw new Error("Indicadores indisponíveis no momento.");
  }

  return validarRespostaIndicadores(
    await r.json(),
    pedido
  );
}

/**
 * Cria trechos separados para competências consecutivas.
 * Meses sem dados interrompem a linha.
 */
export function caminhoEvolucao(
  serie: readonly (number | null)[]
): string {

  let anterior=false;

  return serie.map((v,i)=>{

    if(v===null){
      anterior=false;
      return "";
    }

    const comando=anterior?"L":"M";

    anterior=true;

    return `${comando} ${24+i*62},${141-v*1.18}`;

  }).filter(Boolean).join(" ");
}
