const assert=require("node:assert/strict");
const fs=require("node:fs");
const ts=require("typescript");

require.extensions[".ts"]=(mod,file)=>
 mod._compile(
  ts.transpileModule(
   fs.readFileSync(file,"utf8"),
   {
    compilerOptions:{
     module:ts.ModuleKind.CommonJS,
     target:ts.ScriptTarget.ES2022,
     esModuleInterop:true
    }
   }
  ).outputText,
  file
 );

const {
 prepararRelatorioEfetivo:preparar,
 criarXlsxRankingEfetivo:criarXlsx,
 criarPaginasRankingEfetivoPdf:criarPaginas,
 criarPdfRankingEfetivo:criarPdf
}=require("../src/lib/exportar-ranking-efetivo.ts");

const {
 consolidarRankingEfetivo
}=require("../src/lib/consolidacao-ranking-efetivo.ts");

const {
 projetarPreviaEfetiva
}=require("../src/lib/projecao-ranking-efetivo.ts");

const {
 estrelas
}=require("../src/lib/calculo-ranking.ts");

const ExcelJS=require("exceljs");

let aprovados=0;

async function teste(t,fn){
 await fn();
 aprovados++;
 console.log("APROVADO: "+t);
}

function fixture(){

 const pessoas=[
  ["a","001","f1",1],
  ["b","002","f2",1],
  ["c","003","f1",4],
  ["d","004","f2",2]
 ];

 const base={
  escopo:"filiais-autorizadas",
  rankingOficial:false,

  filiais:[
   {id:"f1",nome:"Filial Fictícia A"},
   {id:"f2",nome:"Filial Fictícia B"}
  ],

  colaboradores:pessoas.map(p=>({
   id:p[0],
   empresa_id:"e1",
   nome:"Motorista ficticio "+p[0],
   matricula:p[1],
   filial_id:p[2],
   categoria_id:p[3],
   funcao:"Motorista",
   situacao_rh:"ATIVO",
   participa_programa:true,
   categorizacao_status:"manual",
   desligado_manual:false,
   desligado_em:null
  })),

  categorias:[
   {id:1,nome:"Florestal"},
   {id:2,nome:"Sucro"},
   {id:4,nome:"Bebidas"}
  ],

  registros:[],
  alertas:[]
 };

 for(const p of pessoas){

  for(let mes=0;mes<12;mes++){

   if(p[0]==="d" && mes===10)continue;

   for(const e of estrelas){

    if(
     p[0]==="c" &&
     e==="treinamentos"
    )continue;

    const ajustada=
     p[0]==="a" &&
     e==="produtividade";

    const nota=e==="seguranca"
     ? p[0]==="b"?0:100
     : 90;

    base.registros.push({
     colaboradorId:p[0],
     competencia:
      `2027-${String(mes+1).padStart(2,"0")}-01`,
     estrela:e,
     registro:{
      id:`${p[0]}-${mes}-${e}`,
      original:ajustada?75:nota,
      efetiva:nota,
      ajustada
     }
    });
   }
  }
 }

 return base;
}

function fonte(periodo="mensal"){

 const b=fixture();

 return periodo==="mensal"
  ? projetarPreviaEfetiva(b,0)
  : consolidarRankingEfetivo(
     b,periodo,0
    );
}

async function executar(){

 await teste(
  "Relatorio aceita todos os cinco periodos",
  ()=>{

   for(const periodo of [
    "mensal","ciclo1","ciclo2","ciclo3","anual"
   ]){

    const r=preparar(fonte(periodo));

    assert.equal(r.periodo,periodo);
    assert.equal(r.rankingOficial,false);
    assert.ok(
     r.linhas.every(l=>l.posicao===null)
    );
   }
  }
 );

 await teste(
  "Filiais sao exibidas nominalmente",
  ()=>{

   const r=preparar(fonte());

   assert.equal(
    r.linhas.find(l=>l.id==="a").filial,
    "Filial Fictícia A"
   );
  }
 );

 await teste(
  "Filtros de segmento filial e busca",
  ()=>{

   const r=preparar(fonte(),{
    categoria:"Florestal",
    filialId:"f1",
    busca:"001"
   });

   assert.deepEqual(
    r.linhas.map(l=>l.id),
    ["a"]
   );
  }
 );

 await teste(
  "Ausencias ficam ao final em ambas ordenacoes",
  ()=>{

   for(const ordem of ["maior","menor"]){

    const r=preparar(fonte(),{ordem});

    assert.equal(
     r.linhas.at(-1).score,
     null
    );
   }
  }
 );

 await teste(
  "Calendario anual Sucro preservado",
  ()=>{

   const r=preparar(fonte("anual"));

   const l=r.linhas.find(l=>l.id==="d");

   assert.equal(l.mesesEsperados,9);
   assert.equal(l.mesesCompletos,8);
   assert.equal(l.score,null);
  }
 );

 await teste(
  "Rejeita escopo oficial e posicoes",
  ()=>{

   assert.throws(
    ()=>preparar({
     ...fonte(),
     rankingOficial:true
    }),
    /Escopo/
   );

   const f=fonte();

   f.linhas[0].posicao=1;

   assert.throws(
    ()=>preparar(f),
    /inconsistente/
   );
  }
 );

 await teste(
  "Rejeita filial sem identificacao",
  ()=>{

   const f=fonte();

   f.filiais=[];

   assert.throws(
    ()=>preparar(f),
    /escopo autorizado/
   );
  }
 );

 await teste(
  "Rejeita filtro de filial externa",
  ()=>{

   assert.throws(
    ()=>preparar(
     fonte(),
     {filialId:"externa"}
    ),
    /indisponível/
   );
  }
 );

 await teste(
  "Rejeita nota de Seguranca adulterada",
  ()=>{

   const f=fonte();

   const n=f.linhas.find(
    l=>l.id==="a"
   ).notas.seguranca;

   n.efetiva=90;
   n.ajustada=true;

   assert.throws(
    ()=>preparar(f),
    /Segurança/
   );
  }
 );

 await teste(
  "XLSX real preserva filtros nomes zero e ausencia",
  async()=>{

   const bytes=await criarXlsx(
    fonte(),
    {ordem:"maior"}
   );

   const wb=new ExcelJS.Workbook();

   await wb.xlsx.load(Buffer.from(bytes));

   const ws=wb.getWorksheet(
    "Avaliações efetivas"
   );

   assert.ok(ws);

   assert.equal(ws.rowCount,8);
   assert.equal(ws.getCell("A2").value,
    "HOMOLOGAÇÃO — NÃO OFICIAL — SEM POSIÇÕES"
   );

   assert.equal(ws.getCell("B6").value,"001");
   assert.equal(ws.getCell("C6").value,
    "Filial Fictícia A"
   );

   assert.equal(ws.getCell("E7").value,0);
   assert.equal(ws.getCell("I8").value,null);
   assert.equal(ws.getCell("J8").value,null);

   const detalhe=wb.getWorksheet(
    "Rastreabilidade"
   );

   assert.ok(detalhe);

   assert.equal(
    detalhe.getCell("F7").value,
    75
   );

   assert.equal(
    detalhe.getCell("G7").value,
    90
   );

   assert.equal(
    detalhe.getCell("H7").value,
    true
   );
  }
 );

 await teste(
  "XLSX anual contem detalhes de cada competencia",
  async()=>{

   const bytes=await criarXlsx(
    fonte("anual"),
    {categoria:"Sucro"}
   );

   const wb=new ExcelJS.Workbook();

   await wb.xlsx.load(Buffer.from(bytes));

   assert.equal(
    wb.getWorksheet(
     "Avaliações efetivas"
    ).rowCount,
    6
   );

   const detalhe=wb.getWorksheet(
    "Rastreabilidade"
   );

   assert.equal(
    detalhe.rowCount,
    5+9*5
   );

   assert.equal(
    detalhe.getCell("D6").value,
    "2027-03-01"
   );

   assert.equal(
    detalhe.getCell("D50").value,
    "2027-11-01"
   );
  }
 );

 await teste(
  "Texto externo nao vira formula Excel",
  async()=>{

   const f=fonte();

   f.linhas.find(
    l=>l.id==="a"
   ).nome="=1+1";

   const bytes=await criarXlsx(f);

   const wb=new ExcelJS.Workbook();

   await wb.xlsx.load(Buffer.from(bytes));

   assert.equal(
    wb.getWorksheet(
     "Avaliações efetivas"
    ).getCell("A6").value,
    "'=1+1"
   );
  }
 );

 await teste(
  "PDF paginado possui aviso e filial nominal",
  async()=>{

   const textos=[];

   // Canvas simulado: verifica composição e
   // estrutura do PDF, não fidelidade visual.
   global.document={
    createElement(tag){

     assert.equal(tag,"canvas");

     return {
      width:1684,
      height:1190,

      getContext(){

       return {
        scale(){},
        fillRect(){},
        measureText(v){
         return {width:v.length*5};
        },
        fillText(v){
         textos.push(v);
        }
       };
      },

      toDataURL(){
       return "data:image/jpeg;base64,/9j/2Q==";
      }
     };
    }
   };

   try{

    const paginas=criarPaginas(fonte());

    assert.equal(paginas.length,1);

    assert.ok(
     textos.includes("Filial Fictícia A")
    );

    assert.ok(
     textos.some(t=>t.includes("NÃO OFICIAL"))
    );

    const pdf=criarPdf(fonte());

    assert.equal(pdf.type,"application/pdf");

    const bytes=Buffer.from(
     await pdf.arrayBuffer()
    );

    assert.ok(
     bytes.toString("latin1").startsWith("%PDF")
    );

   }finally{

    delete global.document;
   }
  }
 );

 await teste(
  "Documento nao modifica fonte original",
  ()=>{

   const f=fonte();

   const antes=JSON.stringify(f);

   preparar(f);

   assert.equal(
    JSON.stringify(f),
    antes
   );
  }
 );

 console.log(
  aprovados+" testes de exportacao aprovados."
 );
}

executar().catch(e=>{
 console.error(e);
 process.exitCode=1;
});
