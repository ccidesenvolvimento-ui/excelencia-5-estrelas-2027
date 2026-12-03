const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

require.extensions[".ts"] = (mod, file) =>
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
 consolidarRankingEfetivo: consolidar
}=require("../src/lib/consolidacao-ranking-efetivo.ts");

const {
 projetarPreviaEfetiva
}=require("../src/lib/projecao-ranking-efetivo.ts");

const {
 estrelas
}=require("../src/lib/calculo-ranking.ts");

let aprovados=0;

function teste(nome,fn){
 fn();
 aprovados++;
 console.log("APROVADO: "+nome);
}

function base(categoria="Florestal"){
 return {
  escopo:"filiais-autorizadas",
  rankingOficial:false,
  colaboradores:[{
   id:"p1",
   empresa_id:"e1",
   nome:"Motorista ficticio",
   matricula:"M001",
   filial_id:"f1",
   categoria_id:1,
   funcao:"Motorista",
   situacao_rh:"ATIVO",
   participa_programa:true,
   categorizacao_status:"manual",
   desligado_manual:false,
   desligado_em:null
  }],
  categorias:[{id:1,nome:categoria}],
  registros:[],
  alertas:[]
 };
}

function preencher(
 b,
 indices,
 valores=[100,90,80,90,100]
){
 for(const mes of indices){

  estrelas.forEach((estrela,i)=>{

   const valor=valores[i];

   b.registros.push({
    colaboradorId:"p1",
    competencia:
     `2027-${String(mes+1).padStart(2,"0")}-01`,
    estrela,
    registro:{
     id:`p1-${mes}-${estrela}`,
     original:valor,
     efetiva:valor,
     ajustada:false
    }
   });
  });
 }

 return b;
}

teste("Paridade com a previa mensal existente",()=>{
 const b=preencher(base(),[0]);

 const antiga=projetarPreviaEfetiva(b,0).linhas[0];
 const nova=consolidar(b,"mensal",0).linhas[0];

 assert.equal(nova.score,antiga.score);
 assert.equal(nova.status,antiga.status);
 assert.deepEqual(nova.faltantes,antiga.faltantes);
 assert.deepEqual(nova.competencias[0].notas,antiga.notas);
 assert.equal(nova.posicao,null);
});

teste("Ciclo 1 possui quatro competencias",()=>{
 const b=preencher(base(),[0,1,2,3]);
 const l=consolidar(b,"ciclo1",0).linhas[0];

 assert.equal(l.score,92);
 assert.equal(l.mesesEsperados,4);
 assert.equal(l.mesesCompletos,4);
 assert.deepEqual(
  l.competencias.map(c=>c.mes),
  [0,1,2,3]
 );
});

teste("Ciclo 2 possui maio a agosto",()=>{
 const b=preencher(base(),[4,5,6,7]);
 const l=consolidar(b,"ciclo2",0).linhas[0];

 assert.equal(l.score,92);
 assert.deepEqual(
  l.competencias.map(c=>c.mes),
  [4,5,6,7]
 );
});

teste("Ciclo 3 possui setembro a dezembro",()=>{
 const b=preencher(base(),[8,9,10,11]);
 const l=consolidar(b,"ciclo3",0).linhas[0];

 assert.equal(l.score,92);
 assert.deepEqual(
  l.competencias.map(c=>c.mes),
  [8,9,10,11]
 );
});

teste("Anual exige doze competencias",()=>{
 const b=preencher(
  base(),
  Array.from({length:12},(_,i)=>i)
 );

 const l=consolidar(b,"anual",0).linhas[0];

 assert.equal(l.score,92);
 assert.equal(l.mesesEsperados,12);
 assert.equal(l.mesesCompletos,12);
});

teste("Sucro preserva calendario especial",()=>{
 const b=preencher(
  base("Sucro"),
  [2,3,4,5,6,7,8,9,10]
 );

 const esperados={
  ciclo1:[2,3,4],
  ciclo2:[5,6,7],
  ciclo3:[8,9,10],
  anual:[2,3,4,5,6,7,8,9,10]
 };

 for(const [p,indices] of Object.entries(esperados)){

  const l=consolidar(b,p,0).linhas[0];

  assert.deepEqual(
   l.competencias.map(c=>c.mes),
   indices
  );

  assert.equal(l.score,92);
 }

 for(const mes of [0,1,11]){
  assert.equal(
   consolidar(b,"mensal",mes).linhas.length,
   0
  );
 }
});

teste("Ciclo incompleto nao vira media parcial",()=>{
 const b=preencher(base(),[0,1,2]);
 const l=consolidar(b,"ciclo1",0).linhas[0];

 assert.equal(l.score,null);
 assert.equal(l.status,"Pendente");
 assert.equal(l.mesesCompletos,3);
 assert.equal(l.mesesEsperados,4);
 assert.equal(l.faltantes.length,5);
});

teste("Anual incompleto permanece pendente",()=>{
 const b=preencher(base(),[0]);
 const l=consolidar(b,"anual",0).linhas[0];

 assert.equal(l.score,null);
 assert.equal(l.mesesCompletos,1);
 assert.equal(l.mesesEsperados,12);
 assert.equal(l.faltantes.length,55);
});

teste("Zero de Seguranca preserva inelegibilidade",()=>{
 const b=preencher(base(),[0,1,2,3]);

 const nota=b.registros.find(
  r=>r.estrela==="seguranca"
 );

 nota.registro.original=0;
 nota.registro.efetiva=0;

 const l=consolidar(b,"ciclo1",0).linhas[0];

 assert.equal(l.score,84.5);
 assert.equal(l.status,"Inelegível");
 assert.equal(l.mesesCompletos,4);
 assert.equal(l.posicao,null);
});

teste("Ajuste efetivo altera media e preserva original",()=>{
 const b=preencher(base(),[0,1,2,3]);

 const r=b.registros.find(
  r=>r.estrela==="produtividade"
 );

 r.registro.original=75;
 r.registro.efetiva=95;
 r.registro.ajustada=true;

 const l=consolidar(b,"ciclo1",0).linhas[0];

 assert.equal(l.mediasPilares.produtividade,91.25);
 assert.equal(l.score,92.31);

 const nota=l.competencias[0].notas.produtividade;

 assert.equal(nota.original,75);
 assert.equal(nota.efetiva,95);
 assert.equal(nota.ajustada,true);
});

teste("Notas fora do periodo nao alteram score",()=>{
 const b=preencher(base(),[0,1,2,3]);

 preencher(b,[4],[0,0,0,0,0]);

 const l=consolidar(b,"ciclo1",0).linhas[0];

 assert.equal(l.score,92);
 assert.equal(l.status,"Elegível");
});

teste("Nao participantes ficam fora da consolidacao",()=>{
 const b=preencher(base(),[0]);

 b.colaboradores[0].participa_programa=false;

 assert.equal(
  consolidar(b,"mensal",0).linhas.length,
  0
 );
});

teste("Rejeita notas duplicadas",()=>{
 const b=preencher(base(),[0]);

 b.registros.push({...b.registros[0]});

 assert.throws(
  ()=>consolidar(b,"mensal",0),
  /duplicada/
 );
});

teste("Rejeita registros de pessoa fora do escopo",()=>{
 const b=preencher(base(),[0]);

 b.registros[0].colaboradorId="externo";

 assert.throws(
  ()=>consolidar(b,"mensal",0),
  /escopo/
 );
});

teste("Rejeita alteracao indevida de Seguranca",()=>{
 const b=preencher(base(),[0]);

 b.registros[0].registro.efetiva=90;
 b.registros[0].registro.ajustada=true;

 assert.throws(
  ()=>consolidar(b,"mensal",0),
  /Segurança/
 );
});

teste("Rejeita escopo oficial e periodos invalidos",()=>{
 assert.throws(
  ()=>consolidar(
   {...base(),rankingOficial:true},
   "anual",
   0
  ),
  /Escopo/
 );

 assert.throws(
  ()=>consolidar(base(),"outro",0),
  /Período/
 );

 assert.throws(
  ()=>consolidar(base(),"mensal",12),
  /Competência/
 );
});

teste("Consolidacao permanece nao oficial em todos os periodos",()=>{
 const b=preencher(
  base(),
  Array.from({length:12},(_,i)=>i)
 );

 for(const p of [
  "mensal","ciclo1","ciclo2","ciclo3","anual"
 ]){

  const resultado=consolidar(b,p,0);

  assert.equal(resultado.rankingOficial,false);
  assert.equal(
   resultado.escopo,
   "filiais-autorizadas"
  );

  assert.ok(
   resultado.linhas.every(l=>l.posicao===null)
  );
 }
});

console.log(
 aprovados+" testes de consolidacao aprovados."
);
