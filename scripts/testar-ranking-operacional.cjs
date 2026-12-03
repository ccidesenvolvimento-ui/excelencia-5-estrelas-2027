const assert=require("node:assert/strict");
const fs=require("node:fs");
const {spawnSync}=require("node:child_process");

const testes=[
 "testar-motor-ranking.cjs",
 "testar-leitura-ranking-efetivo.cjs",
 "testar-previa-ranking-efetivo.cjs",
 "testar-diagnostico-prontidao.cjs",
 "testar-rh-temporal.cjs",
 "testar-conciliacao-seguranca.cjs",
 "testar-matriz-bloqueios.cjs",
 "testar-exportacao-previa.cjs",
 "testar-sumario-homologacao.cjs",
 "testar-consolidacao-ranking-efetivo.cjs",
 "testar-classificacao-ranking-efetivo.cjs",
 "testar-indicadores-ranking-efetivo.cjs",
 "testar-identificacao-filiais-ranking.cjs",
 "testar-exportacao-ranking-efetivo.cjs",
 "testar-api-ranking-protegida.cjs",
 "testar-api-exportacao-ranking.cjs",
 "testar-solicitacao-exportacao-ranking.cjs",
 "testar-api-indicadores-ranking.cjs",
 "testar-interface-indicadores-ranking.cjs",
 "testar-visao-geral.cjs",
 "testar-api-ajustes-config.cjs",
 "testar-contratos-ajustes-isolados.cjs",
 "testar-guardrails-integracao.cjs",
 "testar-gate-liberacao.cjs"
];

const env={
 PATH:process.env.PATH??"",
 HOME:process.env.HOME??"",
 LANG:"C.UTF-8",
 CI:"true",
 NEXT_TELEMETRY_DISABLED:"1",
 EXCELENCIA_AUTH_GUARD_ENABLED:"false",
 EXCELENCIA_AJUSTES_API_ENABLED:"false",
 EXCELENCIA_RANKING_PREVIA_ENABLED:"false",
 EXCELENCIA_INDICADORES_ENABLED:"false",
 EXCELENCIA_RANKING_EXPORTACAO_ENABLED:"false",
 EXCELENCIA_IMPORTACOES_NOTAS_CONFIRMACAO_ENABLED:"false"
};

for(const teste of testes){

 assert.ok(
  fs.existsSync("scripts/"+teste),
  "Arquivo inexistente: "+teste
 );
}

for(const arquivo of [
 "src/server/consulta-ranking-efetivo.ts",
 "src/server/api-ranking-efetivo.ts"
]){

 const codigo=fs.readFileSync(arquivo,"utf8");

 assert.doesNotMatch(
  codigo,
  /EXCELENCIA_AJUSTES_API_ENABLED/
 );

 assert.match(
  codigo,
  /EXCELENCIA_AUTH_GUARD_ENABLED/
 );

 assert.match(
  codigo,
  /EXCELENCIA_RANKING_PREVIA_ENABLED/
 );
}

assert.match(
 fs.readFileSync(
  "src/server/api-ajustes-notas.ts",
  "utf8"
 ),
 /EXCELENCIA_AJUSTES_API_ENABLED/
);

console.log(
 "APROVADO: separacao entre leitura e escrita."
);

let aprovados=0;

for(const teste of testes){

 console.log("\n=== "+teste+" ===");

 const resultado=spawnSync(
  process.execPath,
  ["scripts/"+teste],
  {
   env,
   stdio:"inherit",
   timeout:120000
  }
 );

 if(resultado.error){
  throw resultado.error;
 }

 if(resultado.status!==0){
  throw new Error("Falha em "+teste);
 }

 aprovados++;
}

console.log(
 "\nSUITE INTEGRADA APROVADA: "+
 aprovados+"/"+testes.length+
 " ARQUIVOS DE TESTE."
);

console.log(
 "SEM CREDENCIAIS OU BANCO CORPORATIVO."
);
