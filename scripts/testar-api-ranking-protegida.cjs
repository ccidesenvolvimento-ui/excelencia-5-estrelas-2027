const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const vm = require("node:vm");

const fonte = fs.readFileSync(
 "src/server/api-ranking-efetivo.ts",
 "utf8"
);

const codigo = ts.transpileModule(fonte,{
 compilerOptions:{
  module:ts.ModuleKind.CommonJS,
  target:ts.ScriptTarget.ES2022
 }
}).outputText;

const flags = [
 "EXCELENCIA_AUTH_GUARD_ENABLED",
 "EXCELENCIA_RANKING_PREVIA_ENABLED"
];

const ambiente = {
 EXCELENCIA_AJUSTES_API_ENABLED:"false"
};

let consultas = 0;
let erroConsulta = null;

const base = {
 escopo:"filiais-autorizadas",
 rankingOficial:false,
 colaboradores:[],
 categorias:[],
 registros:[],
 alertas:[]
};

const mod = {exports:{}};

function dependencia(nome){
 switch(nome){
  case "server-only":
   return {};

  case "@/lib/indicadores-ranking-efetivo":
    return {
     gerarIndicadoresEfetivos:()=>{
      throw new Error("Indicadores indevidos neste teste");
     }
    };

   case "@/lib/calculo-ranking":
   return {
    periodos:[
     "mensal","ciclo1","ciclo2","ciclo3","anual"
    ].map(id=>({id,nome:id}))
   };

  case "@/lib/consolidacao-ranking-efetivo":
   return {
    consolidarRankingEfetivo:(dados,periodo,mes)=>({
     escopo:dados.escopo,
     rankingOficial:false,
     periodo,
     mes,
     linhas:[],
     avisos:[]
    })
   };


  case "./consulta-ranking-efetivo":
   return {
    consultarBaseRankingEfetivo:async()=>{
     consultas++;
     if(erroConsulta)throw new Error(erroConsulta);
     return base;
    }
   };

  case "@/lib/projecao-ranking-efetivo":
   return {
    projetarPreviaEfetiva:(dados,mes)=>({
     escopo:dados.escopo,
     rankingOficial:false,
     mes,
     linhas:[],
     avisos:[]
    })
   };

  case "@/lib/diagnostico-prontidao-ranking":
   return {
    diagnosticarProntidao:()=>({
     rankingOficial:false
    })
   };

  case "@/lib/conciliacao-seguranca":
   return {
    conciliarSeguranca:()=>({
     rankingOficial:false
    })
   };

  case "@/lib/matriz-bloqueios-homologacao":
   return {
    montarMatrizBloqueios:()=>({
     situacao:"BLOQUEADO",
     rankingOficial:false
    })
   };

  default:
   throw new Error(
    "Dependencia nao permitida: "+nome
   );
 }
}

vm.runInNewContext(codigo,{
 exports:mod.exports,
 module:mod,
 require:dependencia,
 process:{env:ambiente},
 Response,
 Error
});

const {GET}=mod.exports;

async function buscar(mes="0",periodo="mensal"){
 const resposta=await GET({
  nextUrl:new URL(
   "http://localhost/api/ranking-efetivo?mes="+mes+"&periodo="+periodo
  )
 });

 assert.match(
  resposta.headers.get("cache-control")??"",
  /no-store/
 );

 assert.equal(
  resposta.headers.get("x-content-type-options"),
  "nosniff"
 );

 return {
  status:resposta.status,
  body:await resposta.json()
 };
}

async function executar(){

 // Todas as flags desligadas.
 assert.equal((await buscar()).status,503);
 assert.equal(consultas,0);

 for(const flag of flags){
  for(const f of flags)ambiente[f]="true";

  delete ambiente[flag];

  assert.equal((await buscar()).status,503);
  assert.equal(consultas,0);

  console.log(
   "APROVADO: ausencia de "+flag
  );
 }

 for(const flag of flags)ambiente[flag]="true";

 for(const mes of ["-1","12","1.5","abc",""]){
  assert.equal((await buscar(mes)).status,422);
 }

 assert.equal(consultas,0);

 console.log(
  "APROVADO: competencias invalidas bloqueadas."
 );

 erroConsulta="Sessão não autenticada";

 let r=await buscar();

 assert.equal(r.status,401);
 assert.equal(r.body.linhas,undefined);

 console.log(
  "APROVADO: sessao ausente retorna 401."
 );

 erroConsulta="Acesso ao ranking não autorizado";

 r=await buscar();

 assert.equal(r.status,403);
 assert.equal(r.body.linhas,undefined);

 console.log(
  "APROVADO: autorizacao ausente retorna 403."
 );

 erroConsulta="Escopo de filiais inconsistente";

 r=await buscar();

 assert.equal(r.status,503);
 assert.equal(r.body.linhas,undefined);

 assert.ok(
  !JSON.stringify(r.body).includes(erroConsulta)
 );

 console.log(
  "APROVADO: escopo inconsistente bloqueado."
 );

 erroConsulta="Erro interno ficticio do banco";

 r=await buscar();

 assert.equal(r.status,503);

 assert.ok(
  !JSON.stringify(r.body).includes(erroConsulta)
 );

 console.log(
  "APROVADO: erros internos nao expostos."
 );

 erroConsulta=null;

 r=await buscar("0");

 assert.equal(r.status,200);
 assert.equal(r.body.rankingOficial,false);
 assert.equal(r.body.escopo,"filiais-autorizadas");
 assert.equal(r.body.mes,0);
 assert.equal(r.body.linhas.length,0);
 assert.equal(r.body.matriz.situacao,"BLOQUEADO");

 console.log(
  "APROVADO: resposta autorizada e nao oficial."
 );


 // A leitura deve funcionar com ajustes desligados,
 // ausentes ou ligados, sem alterar a autorizacao.

 for(const valor of ["false",undefined,"true"]){

  if(valor===undefined){
   delete ambiente.EXCELENCIA_AJUSTES_API_ENABLED;
  }else{
   ambiente.EXCELENCIA_AJUSTES_API_ENABLED=valor;
  }

  const independente=await buscar("0");

  assert.equal(independente.status,200);
  assert.equal(independente.body.rankingOficial,false);
 }

 ambiente.EXCELENCIA_AJUSTES_API_ENABLED="false";

 console.log(
  "APROVADO: leitura independente da flag de ajustes."
 );

 const antesPeriodoInvalido=consultas;

 for(const periodo of ["outro","ANUAL",""]){
  assert.equal(
   (await buscar("0",periodo)).status,
   422
  );
 }

 assert.equal(consultas,antesPeriodoInvalido);

 console.log(
  "APROVADO: periodos invalidos bloqueados."
 );

 for(const periodo of [
  "ciclo1","ciclo2","ciclo3","anual"
 ]){

  erroConsulta="Acesso ao ranking não autorizado";

  const negado=await buscar("0",periodo);

  assert.equal(negado.status,403);
  assert.equal(negado.body.linhas,undefined);

  erroConsulta=null;

  const agregado=await buscar("0",periodo);

  assert.equal(agregado.status,200);
  assert.equal(agregado.body.periodo,periodo);
  assert.equal(agregado.body.rankingOficial,false);
  assert.equal(
   agregado.body.escopo,
   "filiais-autorizadas"
  );
 }

 console.log(
  "APROVADO: ciclos e anual preservam autorizacao e escopo."
 );

 const proxy=fs.readFileSync(
  "src/proxy.ts",
  "utf8"
 );

 assert.match(
  proxy,
  /const previaRanking\s*=\s*caminhoApi === "\/api\/ranking-efetivo"\s*&&\s*request.method === "GET";/
 );

 assert.match(
  proxy,
  /!previaNotas\s*&&\s*!previaRanking/
 );

 assert.ok(
  proxy.indexOf("await supabase.auth.getUser()") <
  proxy.indexOf("const previaRanking")
 );

 console.log(
  "APROVADO: contrato estrutural do proxy."
 );

 console.log(
  "CONTRATO DA API DE RANKING APROVADO."
 );

 console.log(
  "SEM REDE, CREDENCIAIS OU BANCO CORPORATIVO."
 );
}

executar().catch(erro=>{
 console.error(erro);
 process.exitCode=1;
});
