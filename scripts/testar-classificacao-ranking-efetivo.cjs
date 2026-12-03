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
 classificarParaHomologacao: classificar,
 filtrarClassificacao: filtrar
}=require("../src/lib/classificacao-ranking-efetivo.ts");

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

function fixture(periodo="mensal"){

 const pessoas=[
  ["a","001","f1",1,98],
  ["b","002","f2",1,96],
  ["c","003","f1",1,94],
  ["d","004","f2",1,92],
  ["e","005","f1",4,90],
  ["f","006","f2",1,90],
  ["g","007","f1",1,null]
 ];

 const base={
  escopo:"filiais-autorizadas",
  rankingOficial:false,
  colaboradores:pessoas.map(p=>({
   id:p[0],
   matricula:p[1],
   nome:"Motorista ficticio "+p[0],
   filial_id:p[2],
   empresa_id:"e1",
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
   {id:4,nome:"Bebidas"}
  ],
  registros:[],
  alertas:[]
 };

 for(const pessoa of pessoas){

  if(pessoa[4]===null)continue;

  for(let mes=0;mes<12;mes++){

   for(const estrela of estrelas){

    const valor=estrela==="seguranca"
     ? pessoa[0]==="f"?0:100
     : pessoa[4];

    base.registros.push({
     colaboradorId:pessoa[0],
     competencia:
      `2027-${String(mes+1).padStart(2,"0")}-01`,
     estrela,
     registro:{
      id:`${pessoa[0]}-${mes}-${estrela}`,
      original:valor,
      efetiva:valor,
      ajustada:false
     }
    });
   }
  }
 }

 const identidades=pessoas.map(p=>({
  id:p[0],
  empresaId:"e1",
  dataAdmissao:"2020-01-01"
 }));

 const consolidacao=consolidarRankingEfetivo(
  base,periodo,0
 );

 return {base,consolidacao,identidades};
}

function resultado(periodo="mensal"){
 const f=fixture(periodo);
 return classificar(f.consolidacao,f.identidades);
}

teste("Posicoes independentes por segmento",()=>{

 const r=resultado();

 const florestal=filtrar(r,{
  categoria:"Florestal",
  topN:10
 });

 assert.deepEqual(
  florestal.map(l=>l.posicaoProvisoria),
  [1,2,3,4]
 );

 assert.deepEqual(
  florestal.map(l=>l.id),
  ["a","b","c","d"]
 );

 const bebidas=filtrar(r,{
  categoria:"Bebidas"
 });

 assert.equal(bebidas[0].posicaoProvisoria,1);
});

teste("Filtro de filial preserva posicoes",()=>{

 const r=resultado();

 const linhas=filtrar(r,{
  categoria:"Florestal",
  filialId:"f1",
  topN:10
 });

 assert.deepEqual(
  linhas.map(l=>l.posicaoProvisoria),
  [1,3]
 );
});

teste("Top N nao recalcula classificacao",()=>{

 const linhas=filtrar(resultado(),{
  categoria:"Florestal",
  filialId:"f2",
  topN:3
 });

 assert.deepEqual(
  linhas.map(l=>l.posicaoProvisoria),
  [2]
 );
});

teste("Inelegiveis e pendentes nao recebem posicao",()=>{

 const r=resultado();

 for(const id of ["f","g"]){

  const l=r.linhas.find(l=>l.id===id);

  assert.equal(l.posicaoProvisoria,null);
 }

 assert.equal(
  r.linhas.find(l=>l.id==="f").status,
  "Inelegível"
 );

 assert.equal(
  r.linhas.find(l=>l.id==="g").status,
  "Pendente"
 );
});

teste("Desempate por admissao mais antiga",()=>{

 const f=fixture();

 const a=f.consolidacao.linhas.find(l=>l.id==="a");
 const b=f.consolidacao.linhas.find(l=>l.id==="b");

 b.score=a.score;

 f.identidades.find(i=>i.id==="a").dataAdmissao=
  "2022-01-01";

 f.identidades.find(i=>i.id==="b").dataAdmissao=
  "2018-01-01";

 const r=classificar(
  f.consolidacao,f.identidades
 );

 assert.equal(
  r.linhas.find(l=>l.id==="b").posicaoProvisoria,
  1
 );

 assert.equal(
  r.linhas.find(l=>l.id==="a").posicaoProvisoria,
  2
 );
});

teste("Desempate tecnico estavel",()=>{

 const f=fixture();

 const a=f.consolidacao.linhas.find(l=>l.id==="a");
 const b=f.consolidacao.linhas.find(l=>l.id==="b");

 b.score=a.score;

 const r=classificar(
  f.consolidacao,f.identidades
 );

 assert.equal(
  r.linhas.find(l=>l.id==="a").posicaoProvisoria,
  1
 );
});

teste("Admissao inexistente bloqueia classificacao",()=>{

 const f=fixture();

 f.identidades=f.identidades.filter(i=>i.id!=="a");

 assert.throws(
  ()=>classificar(f.consolidacao,f.identidades),
  /ausente/
 );
});

teste("Admissao invalida bloqueia classificacao",()=>{

 const f=fixture();

 f.identidades[0].dataAdmissao="2027-02-30";

 assert.throws(
  ()=>classificar(f.consolidacao,f.identidades),
  /inválida/
 );
});

teste("Colaborador duplicado bloqueia classificacao",()=>{

 const f=fixture();

 f.consolidacao.linhas.push(
  {...f.consolidacao.linhas[0]}
 );

 assert.throws(
  ()=>classificar(f.consolidacao,f.identidades),
  /inválida/
 );
});

teste("Score inconsistente bloqueia classificacao",()=>{

 const f=fixture();

 f.consolidacao.linhas[0].score=101;

 assert.throws(
  ()=>classificar(f.consolidacao,f.identidades),
  /inválida/
 );
});

teste("Avaliacao incompleta nao recebe classificacao",()=>{

 const f=fixture();

 f.consolidacao.linhas[0].mesesCompletos=0;

 assert.throws(
  ()=>classificar(f.consolidacao,f.identidades),
  /incompleta/
 );
});

teste("Todos os periodos aceitam classificacao candidata",()=>{

 for(const periodo of [
  "mensal","ciclo1","ciclo2","ciclo3","anual"
 ]){

  const r=resultado(periodo);

  assert.equal(r.periodo,periodo);

  assert.equal(
   r.linhas.find(l=>l.id==="a").posicaoProvisoria,
   1
  );
 }
});

teste("Todos os oito segmentos possuem classificacao independente",()=>{

 const f=fixture();

 const modelo=f.consolidacao.linhas[0];

 f.consolidacao.linhas=categorias.map(
  (categoria,i)=>({
   ...modelo,
   id:`teste-${i}`,
   categoria
  })
 );

 f.identidades=f.consolidacao.linhas.map(l=>({
  id:l.id,
  empresaId:"e1",
  dataAdmissao:"2020-01-01"
 }));

 const r=classificar(
  f.consolidacao,f.identidades
 );

 assert.equal(r.linhas.length,8);

 assert.ok(
  r.linhas.every(l=>l.posicaoProvisoria===1)
 );
});

teste("Classificacao candidata nao altera consolidacao original",()=>{

 const f=fixture();

 const antes=JSON.stringify(f.consolidacao);

 classificar(f.consolidacao,f.identidades);

 assert.equal(
  JSON.stringify(f.consolidacao),
  antes
 );
});

teste("Posicoes oficiais continuam bloqueadas",()=>{

 const r=resultado();

 assert.equal(r.rankingOficial,false);

 assert.equal(
  r.escopo,
  "homologacao-nao-oficial"
 );

 assert.ok(
  r.linhas.every(l=>l.posicao===null)
 );
});

teste("Rejeita tentativa de declarar escopo oficial",()=>{

 const f=fixture();

 assert.throws(
  ()=>classificar(
   {...f.consolidacao,rankingOficial:true},
   f.identidades
  ),
  /Escopo/
 );
});

teste("Top N invalido e rejeitado",()=>{

 assert.throws(
  ()=>filtrar(resultado(),{topN:0}),
  /Top N/
 );
});

console.log(
 aprovados+" testes de classificacao aprovados."
);
