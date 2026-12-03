const assert=require("node:assert/strict");
const fs=require("node:fs");
const ts=require("typescript");
const vm=require("node:vm");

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

const motor=require(
 "../src/lib/calculo-ranking.ts"
);

const indicadores=require(
 "../src/lib/indicadores-ranking-efetivo.ts"
);

const codigo=ts.transpileModule(
 fs.readFileSync(
  "src/server/api-ranking-efetivo.ts",
  "utf8"
 ),
 {
  compilerOptions:{
   module:ts.ModuleKind.CommonJS,
   target:ts.ScriptTarget.ES2022
  }
 }
).outputText;

let chamadas=0;
let autenticado=true;
let autorizado=true;
let falha=false;

const base={
 escopo:"filiais-autorizadas",
 rankingOficial:false,

 colaboradores:[{
  id:"PESSOA-SECRETA-FICTICIA",
  empresa_id:"e1",
  matricula:"MATRICULA-FICTICIA",
  nome:"NOME-INDIVIDUAL-FICTICIO",
  filial_id:"f1",
  categoria_id:1,
  funcao:"Motorista",
  situacao_rh:"ATIVO",
  participa_programa:true,
  categorizacao_status:"manual",
  desligado_manual:false,
  desligado_em:null
 }],

 categorias:[
  {id:1,nome:"Florestal"}
 ],

 filiais:[
  {id:"f1",nome:"Filial Fictícia A"}
 ],

 registros:motor.estrelas.map(e=>({
  colaboradorId:"PESSOA-SECRETA-FICTICIA",
  competencia:"2027-01-01",
  estrela:e,
  registro:{
   id:"NOTA-FICTICIA-"+e,
   original:100,
   efetiva:100,
   ajustada:false
  }
 })),

 alertas:[
  "Alerta nominal: PESSOA-SECRETA-FICTICIA"
 ]
};

const env={
 EXCELENCIA_AUTH_GUARD_ENABLED:"true",
 EXCELENCIA_AJUSTES_API_ENABLED:"false",
 EXCELENCIA_RANKING_PREVIA_ENABLED:"true",
 EXCELENCIA_INDICADORES_ENABLED:"false"
};

const api={};

const sandbox={
 exports:api,
 Response,
 Error,
 process:{env},

 require(nome){

  switch(nome){

   case "server-only":
    return {};

   case "./consulta-ranking-efetivo":

    return {

     consultarBaseRankingEfetivo:async(finalidade)=>{

      chamadas++;

      assert.equal(finalidade,"indicadores");

      if(!autenticado){
       throw new Error("Sessão não autenticada");
      }

      if(!autorizado){
       throw new Error("Acesso ao ranking não autorizado");
      }

      if(falha){
       throw new Error("Erro interno fictício");
      }

      return base;
     }
    };

   case "@/lib/calculo-ranking":
    return motor;

   case "@/lib/indicadores-ranking-efetivo":
    return indicadores;

   case "@/lib/projecao-ranking-efetivo":

    return {
     projetarPreviaEfetiva:()=>{
      throw new Error("Projecao nominal indevida");
     }
    };

   case "@/lib/consolidacao-ranking-efetivo":

    return {
     consolidarRankingEfetivo:()=>{
      throw new Error("Resposta nominal indevida");
     }
    };

   case "@/lib/diagnostico-prontidao-ranking":

    return {
     diagnosticarProntidao:()=>{
      throw new Error("Diagnostico nominal indevido");
     }
    };

   case "@/lib/conciliacao-seguranca":

    return {
     conciliarSeguranca:()=>{
      throw new Error("Conciliacao nominal indevida");
     }
    };

   case "@/lib/matriz-bloqueios-homologacao":

    return {
     montarMatrizBloqueios:()=>{
      throw new Error("Matriz nominal indevida");
     }
    };

   default:
    throw new Error(
     "Dependencia inesperada: "+nome
    );
  }
 }
};

vm.runInNewContext(codigo,sandbox);

async function buscar(extra=""){

 const r=await api.GET({
  nextUrl:new URL(
   "http://localhost/api/ranking-efetivo"+
   "?mes=0&finalidade=indicadores"+extra
  )
 });

 return {
  status:r.status,
  body:await r.json(),
  headers:r.headers
 };
}

let aprovados=0;

async function teste(nome,fn){

 await fn();

 aprovados++;

 console.log("APROVADO: "+nome);
}

async function executar(){

 await teste(
  "Indicadores desabilitados por padrao",
  async()=>{

   const r=await buscar();

   assert.equal(r.status,503);
   assert.equal(chamadas,0);
  }
 );

 env.EXCELENCIA_INDICADORES_ENABLED="true";

 await teste(
  "Sem sessao retorna 401",
  async()=>{

   autenticado=false;

   try{

    const r=await buscar();

    assert.equal(r.status,401);

   }finally{

    autenticado=true;
   }
  }
 );

 await teste(
  "Sem permissao retorna 403",
  async()=>{

   autorizado=false;

   try{

    const r=await buscar();

    assert.equal(r.status,403);

   }finally{

    autorizado=true;
   }
  }
 );

 await teste(
  "Resposta autorizada contem somente agregados",
  async()=>{

   const r=await buscar();

   assert.equal(r.status,200);
   assert.equal(r.body.rankingOficial,false);
   assert.equal(r.body.resumo.media,100);
   assert.equal(r.body.resumo.participantes,1);
   assert.equal(r.body.evolucaoMensal.length,12);
   assert.equal(r.body.segmentos.length,8);

   for(const campo of [
    "linhas",
    "colaboradores",
    "registros",
    "diagnostico",
    "seguranca",
    "matriz"
   ]){
    assert.equal(r.body[campo],undefined);
   }

   const serializado=JSON.stringify(r.body);

   for(const dado of [
    "PESSOA-SECRETA-FICTICIA",
    "MATRICULA-FICTICIA",
    "NOME-INDIVIDUAL-FICTICIO",
    "NOTA-FICTICIA"
   ]){
    assert.ok(!serializado.includes(dado));
   }

   assert.ok(
    r.headers.get("cache-control")
     .includes("no-store")
   );
  }
 );

 await teste(
  "Filtro de segmento limita resumo e preserva evolucao",
  async()=>{

   const geral=await buscar();

   const r=await buscar(
    "&categoria=Bebidas"
   );

   assert.equal(r.status,200);
   assert.equal(r.body.resumo.participantes,0);
   assert.equal(r.body.resumo.media,null);
   assert.equal(r.body.segmentos.length,1);

   assert.deepEqual(
    r.body.evolucaoMensal,
    geral.body.evolucaoMensal
   );
  }
 );

 await teste(
  "Filtro de filial autorizada funciona",
  async()=>{

   const r=await buscar("&filial=f1");

   assert.equal(r.status,200);
   assert.equal(r.body.resumo.media,100);

   assert.deepEqual(
    r.body.filiais,
    [{id:"f1",nome:"Filial Fictícia A"}]
   );
  }
 );

 await teste(
  "Filial externa nao recebe indicadores",
  async()=>{

   const r=await buscar("&filial=externa");

   assert.equal(r.status,403);
   assert.equal(r.body.resumo,undefined);
  }
 );

 await teste(
  "Filtros invalidos bloqueiam antes da consulta",
  async()=>{

   const antes=chamadas;

   for(const filtro of [
    "&categoria=Inexistente",
    "&categoria=",
    "&filial=",
    "&filial=f1&filial=f2",
    "&categoria=Sucro&categoria=Bebidas"
   ]){

    assert.equal(
     (await buscar(filtro)).status,
     422
    );
   }

   assert.equal(chamadas,antes);
  }
 );

 await teste(
  "Indicadores suportam todos os periodos",
  async()=>{

   for(const periodo of [
    "mensal","ciclo1","ciclo2","ciclo3","anual"
   ]){

    const r=await buscar(
     "&periodo="+periodo
    );

    assert.equal(r.status,200);
    assert.equal(r.body.periodo,periodo);
    assert.equal(r.body.rankingOficial,false);
    assert.equal(r.body.evolucaoMensal.length,12);
    assert.equal(r.body.linhas,undefined);
   }
  }
 );

 await teste(
  "Falhas internas nao revelam dados",
  async()=>{

   falha=true;

   try{

    const r=await buscar();

    assert.equal(r.status,503);
    assert.equal(r.body.resumo,undefined);

    assert.ok(
     !JSON.stringify(r.body)
      .includes("Erro interno fictício")
    );

   }finally{

    falha=false;
   }
  }
 );

 console.log(
  aprovados+" testes da API de indicadores aprovados."
 );
}

executar().catch(e=>{
 console.error(e);
 process.exitCode=1;
});
