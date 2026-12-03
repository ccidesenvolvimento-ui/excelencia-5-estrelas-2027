/**
 * Relatórios efetivos de homologação.
 * Não consulta banco, não concede permissões
 * e não publica classificação oficial.
 */

import {
  categorias,
  estrelas,
  meses,
  mesesPeriodo,
  periodos,
  formatarNota,
  rotuloEstrela,
  type Categoria,
  type Periodo,
  type NotasRastreaveis
} from "./calculo-ranking";

import type {
  PreviaRanking
} from "./projecao-ranking-efetivo";

import type {
  ConsolidacaoRanking
} from "./consolidacao-ranking-efetivo";

import {
  validarFiliaisRanking,
  rotuloFiltroFilial
} from "./identificacao-filiais-ranking";

import {
  criarPDFDireto
} from "./relatorio-ranking-pdf";

export type FonteRelatorioEfetivo =
  PreviaRanking | ConsolidacaoRanking;

export type FiltrosRelatorioEfetivo = {
  categoria?: Categoria;
  filialId?: string;
  busca?: string;
  ordem?: "maior" | "menor";
};

export type LinhaRelatorioEfetivo = {
  id: string;
  nome: string;
  matricula: string;
  filialId: string;
  filial: string;
  categoria: Categoria;
  status: "Elegível" | "Inelegível" | "Pendente";
  score: number | null;
  posicao: null;
  faltantes: string[];
  medias: (number | null)[];
  competencias: {
    mes: number;
    competencia: string;
    notas: NotasRastreaveis;
  }[];
  mesesCompletos: number;
  mesesEsperados: number;
};

export type DocumentoRankingEfetivo = {
  escopo: "filiais-autorizadas";
  rankingOficial: false;
  periodo: Periodo;
  mes: number;
  tituloPeriodo: string;
  descricaoFiltros: string;
  linhas: LinhaRelatorioEfetivo[];
  avisos: string[];
};

function notaValida(n: unknown): n is number {
  return typeof n === "number" &&
    Number.isFinite(n) &&
    n >= 0 &&
    n <= 100;
}

function validarNotas(notas: NotasRastreaveis) {

  if (!notas || typeof notas !== "object") {
    throw new Error("Notas inválidas no relatório");
  }

  for (const estrela of estrelas) {

    const n = notas[estrela];

    if (n === undefined) continue;

    if (
      !n ||
      !n.id ||
      typeof n.ajustada !== "boolean" ||
      !notaValida(n.original) ||
      !notaValida(n.efetiva) ||
      (!n.ajustada && n.original !== n.efetiva)
    ) {
      throw new Error("Nota inválida no relatório");
    }

    if (
      estrela === "seguranca" &&
      (
        n.ajustada ||
        n.original !== n.efetiva ||
        ![0,100].includes(n.efetiva)
      )
    ) {
      throw new Error("Segurança inconsistente");
    }
  }
}

function textoSeguro(v: string): string {

  // Evita interpretação de valores externos
  // como fórmulas de planilha.
  return /^[\s\u0000-\u001f]*[=+@\-]/.test(v)
    ? "'" + v
    : v;
}

export function prepararRelatorioEfetivo(
  fonte: FonteRelatorioEfetivo,
  filtros: FiltrosRelatorioEfetivo = {}
): DocumentoRankingEfetivo {

  if (
    fonte.escopo !== "filiais-autorizadas" ||
    fonte.rankingOficial !== false ||
    !Number.isInteger(fonte.mes) ||
    fonte.mes < 0 ||
    fonte.mes > 11 ||
    !Array.isArray(fonte.linhas) ||
    !Array.isArray(fonte.avisos) ||
    !fonte.avisos.every(a => typeof a === "string")
  ) {
    throw new Error("Escopo de relatório inválido");
  }

  const periodo =
    "periodo" in fonte ? fonte.periodo : "mensal";

  if (!periodos.some(p => p.id === periodo)) {
    throw new Error("Período inválido");
  }

  if (
    filtros.categoria !== undefined &&
    !categorias.includes(filtros.categoria)
  ) {
    throw new Error("Segmento inválido");
  }

  if (
    filtros.ordem !== undefined &&
    !["maior","menor"].includes(filtros.ordem)
  ) {
    throw new Error("Ordenação inválida");
  }

  if (
    filtros.busca !== undefined &&
    (
      typeof filtros.busca !== "string" ||
      filtros.busca.length > 200
    )
  ) {
    throw new Error("Busca inválida");
  }

  // Esta validação verifica consistência do documento.
  // A autorização efetiva deve vir do servidor.
  const filiais = validarFiliaisRanking(
    fonte.filiais ?? [],
    new Set((fonte.filiais ?? []).map(f => f.id)),
    fonte.linhas.map(l => l.filialId)
  );

  if (
    filtros.filialId !== undefined &&
    !filiais.some(f => f.id === filtros.filialId)
  ) {
    throw new Error("Filial indisponível no relatório");
  }

  const ids = new Set<string>();

  const linhas = fonte.linhas.map(
    (l): LinhaRelatorioEfetivo => {

      if (
        !l.id ||
        ids.has(l.id) ||
        !l.nome ||
        !l.matricula ||
        !l.filialId ||
        !categorias.includes(l.categoria) ||
        l.posicao !== null ||
        !["Elegível","Inelegível","Pendente"]
          .includes(l.status) ||
        !Array.isArray(l.faltantes) ||
        !l.faltantes.every(f => typeof f === "string") ||
        (
          l.score !== null &&
          !notaValida(l.score)
        ) ||
        (
          (l.status === "Pendente") !==
          (l.score === null)
        )
      ) {
        throw new Error("Linha de relatório inconsistente");
      }

      ids.add(l.id);

      const indices = mesesPeriodo(
        l.categoria,
        periodo,
        fonte.mes
      );

      if (
        periodo === "mensal" &&
        l.categoria === "Sucro" &&
        (fonte.mes < 2 || fonte.mes > 10)
      ) {
        throw new Error("Competência Sucro inválida");
      }

      const competencias =
        "competencias" in l
          ? l.competencias.map(c => ({
              mes: c.mes,
              competencia: c.competencia,
              notas: c.notas
            }))
          : [{
              mes: fonte.mes,
              competencia: l.competencia,
              notas: l.notas
            }];

      if (
        competencias.length !== indices.length ||
        competencias.some((c,i) =>
          c.mes !== indices[i] ||
          c.competencia !==
            `2027-${String(c.mes+1).padStart(2,"0")}-01`
        )
      ) {
        throw new Error("Calendário inconsistente");
      }

      for (const c of competencias) {
        validarNotas(c.notas);
      }

      const medias = estrelas.map(e => {

        const valor = "mediasPilares" in l
          ? l.mediasPilares[e]
          : l.notas[e]?.efetiva;

        if (valor === undefined) return null;

        if (!notaValida(valor)) {
          throw new Error("Média de pilar inválida");
        }

        return valor;
      });

      const mesesCompletos = competencias.filter(
        c => estrelas.every(e =>
          c.notas[e] !== undefined
        )
      ).length;

      if (
        (l.score !== null) !==
        (mesesCompletos === indices.length)
      ) {
        throw new Error("Cobertura de notas inconsistente");
      }

      return {
        id:l.id,
        nome:l.nome,
        matricula:l.matricula,
        filialId:l.filialId,
        filial:rotuloFiltroFilial(filiais,l.filialId),
        categoria:l.categoria,
        status:l.status,
        score:l.score,
        posicao:null,
        faltantes:[...l.faltantes],
        medias,
        competencias,
        mesesCompletos,
        mesesEsperados:indices.length
      };
    }
  );

  const busca = (filtros.busca ?? "")
    .trim()
    .toLocaleLowerCase("pt-BR");

  const selecionadas = linhas.filter(l =>

    (
      !filtros.categoria ||
      l.categoria === filtros.categoria
    ) &&

    (
      !filtros.filialId ||
      l.filialId === filtros.filialId
    ) &&

    `${l.nome} ${l.matricula}`
      .toLocaleLowerCase("pt-BR")
      .includes(busca)
  );

  selecionadas.sort((a,b) => {

    if (a.score === null && b.score !== null) return 1;
    if (b.score === null && a.score !== null) return -1;

    const diferenca = filtros.ordem === "menor"
      ? (a.score ?? 0) - (b.score ?? 0)
      : (b.score ?? 0) - (a.score ?? 0);

    return diferenca ||
      a.nome.localeCompare(b.nome,"pt-BR") ||
      a.id.localeCompare(b.id);
  });

  const tituloPeriodo = periodo === "mensal"
    ? `${meses[fonte.mes]}/2027`
    : `${periodos.find(p=>p.id===periodo)?.nome}/2027`;

  return {
    escopo:"filiais-autorizadas",
    rankingOficial:false,
    periodo,
    mes:fonte.mes,
    tituloPeriodo,

    descricaoFiltros:[
      filtros.categoria ?? "Todos os segmentos",
      filtros.filialId
        ? rotuloFiltroFilial(filiais,filtros.filialId)
        : "Todas as filiais autorizadas",
      busca ? "Busca aplicada" : "Sem busca",
      filtros.ordem === "menor"
        ? "Score crescente"
        : "Score decrescente"
    ].join(" | "),

    linhas:selecionadas,

    avisos:[
      ...fonte.avisos,
      "PRÉVIA NÃO OFICIAL — SEM POSIÇÕES.",
      "Não utilizar para premiação ou decisões de RH.",
      "Ausência de dados não equivale a nota zero."
    ]
  };
}

export async function criarXlsxRankingEfetivo(
  fonte: FonteRelatorioEfetivo,
  filtros: FiltrosRelatorioEfetivo = {}
): Promise<Uint8Array> {

  const d = prepararRelatorioEfetivo(
    fonte,
    filtros
  );

  const ExcelJS = (await import("exceljs")).default;

  const workbook = new ExcelJS.Workbook();

  workbook.creator =
    "Programa Excelência 5 Estrelas 2027";

  const resumo = workbook.addWorksheet(
    "Avaliações efetivas",
    {views:[{state:"frozen",ySplit:5}]}
  );

  resumo.columns = [
    {width:35},
    {width:18},
    {width:30},
    {width:38},
    ...Array.from({length:5},()=>({width:20})),
    {width:15},
    {width:24},
    {width:22},
    {width:65}
  ];

  function cabecalho(
    ws: typeof resumo,
    titulos: string[]
  ) {

    const total = titulos.length;

    const textos = [
      "PROGRAMA EXCELÊNCIA 5 ESTRELAS 2027",
      "HOMOLOGAÇÃO — NÃO OFICIAL — SEM POSIÇÕES",
      d.tituloPeriodo,
      d.descricaoFiltros
    ];

    textos.forEach((texto,i)=>{

      const linha=i+1;

      ws.mergeCells(linha,1,linha,total);

      const cell=ws.getCell(linha,1);

      cell.value=textoSeguro(texto);

      cell.font={
        bold:true,
        size:linha===1?16:11,
        color:{argb:"FFFFFFFF"}
      };

      cell.fill={
        type:"pattern",
        pattern:"solid",
        fgColor:{
          argb:linha===2?"FF842B32":"FF113B5B"
        }
      };

      cell.alignment={
        vertical:"middle",
        wrapText:true
      };

      ws.getRow(linha).height=28;
    });

    const linha=ws.getRow(5);

    linha.values=titulos;

    linha.height=32;

    linha.eachCell(cell=>{

      cell.font={
        bold:true,
        color:{argb:"FFFFFFFF"}
      };

      cell.fill={
        type:"pattern",
        pattern:"solid",
        fgColor:{argb:"FF174E73"}
      };

      cell.alignment={
        vertical:"middle",
        wrapText:true
      };
    });
  }

  cabecalho(resumo,[
    "Colaborador",
    "Matrícula",
    "Filial",
    "Segmento",
    ...estrelas.map(e=>rotuloEstrela(
      e,
      filtros.categoria ?? null
    )),
    "Score efetivo",
    "Situação provisória",
    "Competências completas",
    "Pendências"
  ]);

  for(const l of d.linhas){

    const row=resumo.addRow([
      textoSeguro(l.nome),
      textoSeguro(l.matricula),
      textoSeguro(l.filial),
      textoSeguro(l.categoria),
      ...l.medias,
      l.score,
      l.status,
      `${l.mesesCompletos}/${l.mesesEsperados}`,
      textoSeguro(l.faltantes.join("; "))
    ]);

    for(let col=5;col<=10;col++){
      row.getCell(col).numFmt="0.00";
    }
  }

  resumo.autoFilter={
    from:{row:5,column:1},
    to:{row:5+d.linhas.length,column:13}
  };

  const detalhe=workbook.addWorksheet(
    "Rastreabilidade",
    {views:[{state:"frozen",ySplit:5}]}
  );

  detalhe.columns=[
    {width:35},
    {width:18},
    {width:30},
    {width:18},
    {width:25},
    {width:16},
    {width:16},
    {width:16}
  ];

  cabecalho(detalhe,[
    "Colaborador",
    "Matrícula",
    "Filial",
    "Competência",
    "Pilar",
    "Original",
    "Efetiva",
    "Ajustada"
  ]);

  for(const l of d.linhas){

    for(const c of l.competencias){

      for(const e of estrelas){

        const n=c.notas[e];

        const row=detalhe.addRow([
          textoSeguro(l.nome),
          textoSeguro(l.matricula),
          textoSeguro(l.filial),
          c.competencia,
          rotuloEstrela(e,l.categoria),
          n?.original ?? null,
          n?.efetiva ?? null,
          n?.ajustada ?? null
        ]);

        row.getCell(6).numFmt="0.00";
        row.getCell(7).numFmt="0.00";
      }
    }
  }

  for(const ws of [resumo,detalhe]){

    ws.eachRow((row,i)=>{

      if(i<=5)return;

      row.height=25;

      row.eachCell({
        includeEmpty:true
      },cell=>{

        cell.fill={
          type:"pattern",
          pattern:"solid",
          fgColor:{
            argb:i%2?"FFF0F5FA":"FFFFFFFF"
          }
        };

        cell.alignment={
          vertical:"middle",
          wrapText:true
        };
      });
    });
  }

  const avisos=workbook.addWorksheet(
    "Limitações"
  );

  avisos.columns=[{width:115}];

  for(const aviso of d.avisos){

    avisos.addRow([textoSeguro(aviso)]);
  }

  return new Uint8Array(
    await workbook.xlsx.writeBuffer()
  );
}

export function criarPaginasRankingEfetivoPdf(
  fonte: FonteRelatorioEfetivo,
  filtros: FiltrosRelatorioEfetivo = {}
): HTMLCanvasElement[] {

  const d=prepararRelatorioEfetivo(
    fonte,
    filtros
  );

  if(typeof document==="undefined"){
    throw new Error("PDF disponível somente no navegador");
  }

  const paginas: HTMLCanvasElement[]=[];

  const max=12;

  const total=Math.max(
    1,
    Math.ceil(d.linhas.length/max)
  );

  for(let indice=0;indice<total;indice++){

    const canvas=document.createElement("canvas");

    canvas.width=1684;
    canvas.height=1190;

    const ctx=canvas.getContext("2d");

    if(!ctx){
      throw new Error("Canvas indisponível");
    }

    ctx.scale(2,2);

    ctx.fillStyle="#FFFFFF";
    ctx.fillRect(0,0,842,595);

    ctx.fillStyle="#113B5B";
    ctx.fillRect(0,0,842,114);

    ctx.fillStyle="#FFFFFF";
    ctx.font="bold 19px Arial";

    ctx.fillText(
      "PROGRAMA EXCELÊNCIA 5 ESTRELAS 2027",
      24,34
    );

    ctx.font="bold 12px Arial";
    ctx.fillStyle="#FFD2D5";

    ctx.fillText(
      "HOMOLOGAÇÃO — NÃO OFICIAL — SEM POSIÇÕES",
      24,57
    );

    ctx.font="11px Arial";
    ctx.fillStyle="#FFFFFF";

    ctx.fillText(d.tituloPeriodo,24,78);

    function texto(
      valor:string,
      x:number,
      y:number,
      largura:number
    ){

      let v=valor;

      while(
        v.length>0 &&
        ctx!.measureText(v).width>largura
      ){
        v=v.slice(0,-1);
      }

      if(v!==valor && v.length){
        v=v.slice(0,-1)+"…";
      }

      ctx!.fillText(v,x,y,largura);
    }

    ctx.font="9px Arial";

    texto(
      d.descricaoFiltros,
      24,99,790
    );

    const xs=[
      24,200,315,
      430,488,546,604,662,
      724
    ];

    const colunas=[
      "Colaborador",
      "Filial",
      "Segmento",
      "Seg.",
      "Prod.",
      "Dir.",
      "Jorn.",
      "Trein.",
      "Score"
    ];

    ctx.fillStyle="#17314C";
    ctx.font="bold 9px Arial";

    colunas.forEach((v,i)=>
      ctx.fillText(v,xs[i],137)
    );

    const linhas=d.linhas.slice(
      indice*max,
      (indice+1)*max
    );

    linhas.forEach((l,i)=>{

      const y=156+i*29;

      if(i%2===0){

        ctx.fillStyle="#EDF4FA";
        ctx.fillRect(20,y-13,800,28);
      }

      ctx.fillStyle="#142A41";
      ctx.font="9px Arial";

      texto(l.nome,24,y,169);
      texto(l.filial,200,y,108);
      texto(l.categoria,315,y,108);

      l.medias.forEach((n,j)=>{

        texto(
          formatarNota(n),
          xs[3+j],
          y,
          52
        );
      });

      ctx.font="bold 10px Arial";

      texto(
        l.score===null
          ?"Sem dados"
          :formatarNota(l.score),
        724,y,92
      );

      ctx.font="8px Arial";
      ctx.fillStyle="#4A5C70";

      texto(l.matricula,24,y+11,169);

      texto(
        `${l.status} · ${l.mesesCompletos}/${l.mesesEsperados} competências`,
        315,y+11,400
      );
    });

    if(!linhas.length){

      ctx.fillStyle="#334E67";
      ctx.font="12px Arial";

      ctx.fillText(
        "Nenhuma avaliação encontrada para os filtros.",
        24,165
      );
    }

    ctx.fillStyle="#842B32";
    ctx.font="bold 10px Arial";

    ctx.fillText(
      "Prévia restrita às filiais autorizadas. Não utilizar para premiação.",
      24,528
    );

    ctx.fillStyle="#334E67";
    ctx.font="9px Arial";

    ctx.fillText(
      "As notas exibidas são efetivas. Rastreabilidade completa e pendências no XLSX.",
      24,547
    );

    ctx.fillText(
      `Página ${indice+1} de ${total}`,
      720,573
    );

    paginas.push(canvas);
  }

  return paginas;
}

export function criarPdfRankingEfetivo(
  fonte: FonteRelatorioEfetivo,
  filtros: FiltrosRelatorioEfetivo = {}
): Blob {

  return criarPDFDireto(
    criarPaginasRankingEfetivoPdf(
      fonte,
      filtros
    )
  );
}
