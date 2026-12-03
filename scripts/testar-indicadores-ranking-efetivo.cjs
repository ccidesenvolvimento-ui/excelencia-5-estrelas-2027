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
     target:ts.ScriptTarget.ES2022
    }
   }
  ).outputText,
  file
 );

const {
 gerarIndicadoresEfetivos: gerar,
 mediasPorSegmentoEfetivas: segmentos,
 mediaEfetiva: media
}=require("../src/lib/indicadores-ranking-efetivo.ts");

const {
 consolidarRankingEfetivo
}=require("../src/lib/consolidacao-ranking-efetivo.ts");

const {
 estrelas,
 categorias
}=require("../src/lib/calculo-ranking.ts");

let aprovados=0;

function teste(nome,fn){
 fn();
 aprovados++;
 console.log("APROVADO: "+nome);
}

function fixture(){

 const pessoas=[
  ["a","f1",1],
  ["b","f2",1],
  ["c","f1",4],
  ["d","f2",4],
  ["e","f1",2]
 ];

 const base={
  escopo:"filiais-autorizadas",
  rankingOficial:false,

  colaboradores:pessoas.map(p=>({
   id:p[0],
   empresa_id:"e1",
   nome:"Motorista ficticio "+p[0],
   matricula:p[0],
   filial_id:p[1],
   categoria_id:p[2],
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

 function inserir(id,mes,valores){

  estrelas.forEach((estrela,i)=>{

   const nota=valores[i];

   if(nota===undefined)return;

   base.registros.push({
    colaboradorId:id,

    competencia:
     `2027-${String(mes+1).padStart(2,"0")}-01`,

    estrela,

    registro:{
     id:`${id}-${mes}-${estrela}`,
     original:nota,
     efetiva:nota,
     ajustada:false
    }
   });
  });
 }

 // Janeiro:
 // Florestal A = 100
 // Florestal B = 70 (inelegivel)
 // Bebidas C = 93
 // Bebidas D = pendente
 // Sucro fora do calendario

 inserir("a",0,[100,100,100,100,100]);
 inserir("b",0,[0,100,100,100,100]);
 inserir("c",0,[100,90,90,90,90]);
 inserir("d",0,[100,90]);

 // Fevereiro: score zero completo.
 inserir("a",1,[0,0,0,0,0]);

 // Marco: dois scores completos.
 inserir("a",2,[100,80,80,80,80]);
 inserir("e",2,[100,100,100,100,100]);

 return base;
}

teste("Media geral considera somente scores completos",()=>{

 const r=gerar(fixture(),"mensal",0);

 assert.equal(r.resumo.participantes,4);
 assert.equal(r.resumo.avaliados,3);
 assert.equal(r.resumo.media,87.67);
 assert.equal(r.resumo.pendentes,1);
 assert.equal(r.resumo.inelegiveis,1);
 assert.equal(r.resumo.elegiveis,2);
});

teste("Segmentos ordenados pela maior media",()=>{

 const r=gerar(fixture(),"mensal",0);

 assert.equal(r.segmentos[0].nome,"Bebidas");
 assert.equal(r.segmentos[0].media,93);

 assert.equal(r.segmentos[1].nome,"Florestal");
 assert.equal(r.segmentos[1].media,85);

 assert.equal(
  r.segmentos.length,
  categorias.length
 );

 assert.ok(
  r.segmentos.slice(2).every(
   s=>s.media===null
  )
 );
});

teste("Filtro de filial altera indicadores",()=>{

 const r=gerar(
  fixture(),"mensal",0,{filialId:"f1"}
 );

 assert.equal(r.resumo.participantes,2);
 assert.equal(r.resumo.media,96.5);

 assert.equal(r.segmentos[0].nome,"Florestal");
 assert.equal(r.segmentos[0].media,100);
});

teste("Filtro de segmento altera resumo",()=>{

 const r=gerar(
  fixture(),"mensal",0,{categoria:"Bebidas"}
 );

 assert.equal(r.segmentos.length,1);
 assert.equal(r.resumo.media,93);
 assert.equal(r.resumo.participantes,2);
 assert.equal(r.resumo.pendentes,1);
});

teste("Filtros combinados funcionam",()=>{

 const r=gerar(
  fixture(),"mensal",0,{
   categoria:"Florestal",
   filialId:"f2"
  }
 );

 assert.equal(r.resumo.media,70);
 assert.equal(r.resumo.inelegiveis,1);
 assert.equal(r.resumo.participantes,1);
});

teste("Filial sem registros nao inventa resultados",()=>{

 const r=gerar(
  fixture(),"mensal",0,{
   filialId:"inexistente"
  }
 );

 assert.equal(r.resumo.participantes,0);
 assert.equal(r.resumo.media,null);

 assert.ok(
  r.segmentos.every(s=>s.media===null)
 );
});

teste("Evolucao mensal possui doze competencias",()=>{

 const r=gerar(fixture(),"mensal",0);

 assert.equal(r.evolucaoMensal.length,12);

 assert.deepEqual(
  r.evolucaoMensal.map(m=>m.mes),
  Array.from({length:12},(_,i)=>i)
 );

 assert.equal(r.evolucaoMensal[0].media,87.67);
 assert.equal(r.evolucaoMensal[1].media,0);
 assert.equal(r.evolucaoMensal[2].media,93);

 assert.ok(
  r.evolucaoMensal.slice(3).every(
   m=>m.media===null
  )
 );
});

teste("Evolucao permanece independente dos filtros",()=>{

 const b=fixture();

 const geral=gerar(b,"mensal",0);

 const filtrado=gerar(
  b,"mensal",0,{
   categoria:"Bebidas",
   filialId:"f2"
  }
 );

 assert.deepEqual(
  filtrado.evolucaoMensal,
  geral.evolucaoMensal
 );
});

teste("Evolucao independe do periodo selecionado",()=>{

 const b=fixture();
 const geral=gerar(b,"mensal",0);

 for(const periodo of [
  "ciclo1","ciclo2","ciclo3","anual"
 ]){

  const r=gerar(b,periodo,0);

  assert.deepEqual(
   r.evolucaoMensal,
   geral.evolucaoMensal
  );
 }
});

teste("Zero real nao vira ausencia",()=>{

 assert.equal(
  media([
   {score:0,status:"Inelegível"},
   {score:100,status:"Elegível"},
   {score:null,status:"Pendente"}
  ]),
  50
 );

 assert.equal(
  media([{score:0,status:"Inelegível"}]),
  0
 );
});

teste("Ausencia total retorna null",()=>{

 assert.equal(media([]),null);

 assert.equal(
  media([{score:null,status:"Pendente"}]),
  null
 );
});

teste("Score invalido bloqueia indicador",()=>{

 for(const score of [101,-1,NaN,Infinity,null]){

  assert.throws(
   ()=>media([{score,status:"Elegível"}]),
   /Score inválido/
  );
 }

 assert.throws(
  ()=>media([{score:90,status:"Pendente"}]),
  /inconsistente/
 );
});

teste("Consolidacao incompleta nao recebe media parcial",()=>{

 const r=gerar(fixture(),"ciclo1",0);

 assert.equal(r.resumo.media,null);
 assert.equal(r.resumo.avaliados,0);

 assert.ok(
  r.segmentos.every(s=>s.media===null)
 );
});

teste("Rejeita segmento invalido",()=>{

 assert.throws(
  ()=>gerar(fixture(),"mensal",0,{
   categoria:"Inexistente"
  }),
  /Segmento inválido/
 );
});

teste("Rejeita escopo declarado oficial",()=>{

 assert.throws(
  ()=>gerar(
   {...fixture(),rankingOficial:true},
   "mensal",
   0
  ),
  /Escopo/
 );
});

teste("Rejeita posicao oficial na entrada",()=>{

 const consolidado=
  consolidarRankingEfetivo(
   fixture(),"mensal",0
  );

 consolidado.linhas[0].posicao=1;

 assert.throws(
  ()=>segmentos(consolidado),
  /Escopo/
 );
});

teste("Indicadores nao modificam a base original",()=>{

 const b=fixture();
 const antes=JSON.stringify(b);

 gerar(b,"mensal",0);
 gerar(b,"anual",0);

 assert.equal(JSON.stringify(b),antes);
});

teste("Indicadores preservam escopo nao oficial",()=>{

 const r=gerar(fixture(),"mensal",0);

 assert.equal(
  r.escopo,
  "filiais-autorizadas"
 );

 assert.equal(r.rankingOficial,false);
});

console.log(
 aprovados+" testes de indicadores aprovados."
);
