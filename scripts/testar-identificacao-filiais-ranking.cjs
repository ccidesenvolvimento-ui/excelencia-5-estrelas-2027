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
 validarFiliaisRanking:validar,
 nomeFilialRanking:nome,
 rotuloFiltroFilial:rotulo
}=require("../src/lib/identificacao-filiais-ranking.ts");

let aprovados=0;

function teste(t,fn){
 fn();
 aprovados++;
 console.log("APROVADO: "+t);
}

const autorizadas=new Set(["f1","f2"]);

const registros=[
 {id:"f1",nome:"Filial B"},
 {id:"f2",nome:"Filial A"}
];

teste("Nomes ordenados sem alterar IDs",()=>{

 const r=validar(
  registros,autorizadas,["f1","f2"]
 );

 assert.deepEqual(
  r.map(f=>f.id),
  ["f2","f1"]
 );

 assert.equal(nome(r,"f1"),"Filial B");
});

teste("Filial externa ao escopo e rejeitada",()=>{

 assert.throws(
  ()=>validar(
   [...registros,{id:"f3",nome:"Externa"}],
   autorizadas,
   ["f1"]
  ),
  /fora do escopo/
 );
});

teste("Filial utilizada sem cadastro bloqueia consulta",()=>{

 assert.throws(
  ()=>validar(
   [registros[0]],
   autorizadas,
   ["f2"]
  ),
  /ausente/
 );
});

teste("Colaborador externo nao recebe identificacao",()=>{

 assert.throws(
  ()=>validar(
   registros,
   autorizadas,
   ["f3"]
  ),
  /fora do escopo/
 );
});

teste("Duplicacao de identificadores e rejeitada",()=>{

 assert.throws(
  ()=>validar(
   [...registros,registros[0]],
   autorizadas,
   ["f1"]
  ),
  /inválido/
 );
});

teste("Nome vazio e rejeitado",()=>{

 assert.throws(
  ()=>validar(
   [{id:"f1",nome:"   "}],
   autorizadas,
   ["f1"]
  ),
  /inválido/
 );
});

teste("Espacos externos sao removidos",()=>{

 const r=validar(
  [{id:"f1",nome:" Filial A "}],
  autorizadas,
  ["f1"]
 );

 assert.equal(r[0].nome,"Filial A");
});

teste("Filiais homonimas preservam IDs distintos",()=>{

 const r=validar([
  {id:"f1",nome:"Filial A"},
  {id:"f2",nome:"Filial A"}
 ],autorizadas,["f1","f2"]);

 assert.equal(rotulo(r,"f1"),"Filial A (f1)");
 assert.equal(rotulo(r,"f2"),"Filial A (f2)");
});

teste("Filtro distingue nomes semelhantes",()=>{

 const r=validar([
  {id:"f1",nome:"FILIAL A"},
  {id:"f2",nome:"Filial A"}
 ],autorizadas,["f1","f2"]);

 assert.equal(rotulo(r,"f1"),"FILIAL A (f1)");
});

teste("Nome unico dispensa identificador visual",()=>{

 assert.equal(
  rotulo(registros,"f1"),
  "Filial B"
 );
});

teste("Ausencia de nome nao exibe UUID bruto",()=>{

 assert.equal(
  nome(undefined,"f1"),
  "Filial não identificada"
 );
});

teste("Populacao vazia nao inventa filiais",()=>{

 assert.deepEqual(
  validar([],autorizadas,[]),
  []
 );
});

teste("Validacao nao modifica registros originais",()=>{

 const antes=JSON.stringify(registros);

 validar(
  registros,autorizadas,["f1","f2"]
 );

 assert.equal(JSON.stringify(registros),antes);
});

console.log(
 aprovados+" testes de identificacao de filiais aprovados."
);
