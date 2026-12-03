const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const ts=require("typescript");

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

let chamadas=[];
let autenticado=true;
let autorizadoVisualizar=true;
let autorizadoExportar=false;
let escopoValido=true;

const base={
 escopo:"filiais-autorizadas",
 rankingOficial:false,
 colaboradores:[],
 categorias:[],
 filiais:[],
 registros:[],
 alertas:[]
};

const env={
 EXCELENCIA_AUTH_GUARD_ENABLED:"true",
 EXCELENCIA_AJUSTES_API_ENABLED:"false",
 EXCELENCIA_RANKING_PREVIA_ENABLED:"true",
 EXCELENCIA_RANKING_EXPORTACAO_ENABLED:"false"
};

function previa(mes){
 return {
  escopo:"filiais-autorizadas",
  rankingOficial:false,
  mes,
  linhas:[],
  filiais:[],
  avisos:[]
 };
}

const exportsApi={};

const sandbox={
 exports:exportsApi,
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

      chamadas.push(finalidade);

      if(!autenticado){
       throw new Error("Sessão não autenticada");
      }

      if(!autorizadoVisualizar){
       throw new Error("Acesso ao ranking não autorizado");
      }

      if(
       finalidade==="exportar" &&
       !autorizadoExportar
      ){
       throw new Error(
        "Exportação do ranking não autorizada"
       );
      }

      if(!escopoValido){
       throw new Error(
        "Escopo de filiais inconsistente"
       );
      }

      return base;
     }
    };

   case "@/lib/indicadores-ranking-efetivo":
    return {
     gerarIndicadoresEfetivos:()=>{
      throw new Error("Indicadores indevidos neste teste");
     }
    };

   case "@/lib/calculo-ranking":

    return {
     periodos:[
      "mensal",
      "ciclo1",
      "ciclo2",
      "ciclo3",
      "anual"
     ].map(id=>({id,nome:id}))
    };

   case "@/lib/projecao-ranking-efetivo":

    return {
     projetarPreviaEfetiva:(_,mes)=>previa(mes)
    };

   case "@/lib/consolidacao-ranking-efetivo":

    return {
     consolidarRankingEfetivo:(_,periodo,mes)=>({
      ...previa(mes),
      periodo
     })
    };

   case "@/lib/diagnostico-prontidao-ranking":

    return {
     diagnosticarProntidao:()=>({})
    };

   case "@/lib/conciliacao-seguranca":

    return {
     conciliarSeguranca:()=>({})
    };

   case "@/lib/matriz-bloqueios-homologacao":

    return {
     montarMatrizBloqueios:()=>({})
    };

   default:

    throw new Error(
     "Dependencia inesperada: "+nome
    );
  }
 }
};

vm.runInNewContext(codigo,sandbox);

async function buscar(query=""){

 const resposta=await exportsApi.GET({
  nextUrl:new URL(
   "http://localhost/api/ranking-efetivo?mes=0"+query
  )
 });

 return {
  status:resposta.status,
  body:await resposta.json(),
  headers:resposta.headers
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
  "Exportacao desabilitada por padrao",
  async()=>{

   chamadas=[];

   const r=await buscar("&finalidade=exportar");

   assert.equal(r.status,503);
   assert.equal(chamadas.length,0);
  }
 );

 await teste(
  "Visualizacao independe da flag de exportacao",
  async()=>{

   chamadas=[];

   const r=await buscar();

   assert.equal(r.status,200);
   assert.deepEqual(chamadas,["visualizar"]);
  }
 );

 env.EXCELENCIA_RANKING_EXPORTACAO_ENABLED="true";

 await teste(
  "Sessao ausente bloqueia exportacao",
  async()=>{

   autenticado=false;

   try{

    const r=await buscar("&finalidade=exportar");

    assert.equal(r.status,401);
    assert.equal(r.body.linhas,undefined);

   }finally{

    autenticado=true;
   }
  }
 );

 await teste(
  "Visualizar nao equivale a exportar",
  async()=>{

   autorizadoExportar=false;

   const r=await buscar("&finalidade=exportar");

   assert.equal(r.status,403);
   assert.equal(r.body.linhas,undefined);
  }
 );

 await teste(
  "Exportar sem visualizar tambem e bloqueado",
  async()=>{

   autorizadoExportar=true;
   autorizadoVisualizar=false;

   try{

    const r=await buscar("&finalidade=exportar");

    assert.equal(r.status,403);
    assert.equal(r.body.linhas,undefined);

   }finally{

    autorizadoVisualizar=true;
   }
  }
 );

 await teste(
  "Exportacao autorizada nos cinco periodos",
  async()=>{

   autorizadoExportar=true;

   for(const periodo of [
    "mensal",
    "ciclo1",
    "ciclo2",
    "ciclo3",
    "anual"
   ]){

    chamadas=[];

    const r=await buscar(
     "&finalidade=exportar&periodo="+periodo
    );

    assert.equal(r.status,200);
    assert.equal(r.body.rankingOficial,false);

    assert.equal(
     r.body.escopo,
     "filiais-autorizadas"
    );

    assert.deepEqual(chamadas,["exportar"]);

    assert.ok(
     r.headers.get("cache-control")
      .includes("no-store")
    );
   }
  }
 );

 await teste(
  "Revogacao bloqueia a proxima solicitacao",
  async()=>{

   autorizadoExportar=false;

   const negado=await buscar(
    "&finalidade=exportar"
   );

   assert.equal(negado.status,403);

   const consulta=await buscar();

   assert.equal(consulta.status,200);
  }
 );

 await teste(
  "Finalidade invalida ou duplicada nao consulta dados",
  async()=>{

   chamadas=[];

   for(const query of [
    "&finalidade=outra",
    "&finalidade=",
    "&finalidade=EXPORTAR",
    "&finalidade=visualizar&finalidade=exportar"
   ]){

    assert.equal(
     (await buscar(query)).status,
     422
    );
   }

   assert.equal(chamadas.length,0);
  }
 );

 await teste(
  "Escopo inconsistente bloqueia exportacao",
  async()=>{

   autorizadoExportar=true;
   escopoValido=false;

   try{

    const r=await buscar("&finalidade=exportar");

    assert.equal(r.status,503);
    assert.equal(r.body.linhas,undefined);

   }finally{

    escopoValido=true;
   }
  }
 );

 await teste(
  "Guardas originais continuam obrigatorias",
  async()=>{

   for(const flag of [
    "EXCELENCIA_AUTH_GUARD_ENABLED",
    "EXCELENCIA_RANKING_PREVIA_ENABLED"
   ]){

    const anterior=env[flag];

    chamadas=[];
    env[flag]="false";

    try{

     assert.equal(
      (await buscar("&finalidade=exportar")).status,
      503
     );

     assert.equal(chamadas.length,0);

    }finally{

     env[flag]=anterior;
    }
   }
  }
 );

 console.log(
  aprovados+" testes da API de exportacao aprovados."
 );
}

executar().catch(e=>{
 console.error(e);
 process.exitCode=1;
});
