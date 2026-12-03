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
 solicitarFonteExportacao:solicitar,
 validarLimiteRelatorio:limite,
 nomeArquivoRanking:nome
}=require("../src/lib/solicitar-exportacao-ranking.ts");

const pedido={
 periodo:"mensal",
 mes:0,
 formato:"xlsx",
 filtros:{filialId:"f1"}
};

const fixture={
 escopo:"filiais-autorizadas",
 rankingOficial:false,
 mes:0,
 linhas:[],
 filiais:[],
 avisos:[]
};

function resposta(status,body=fixture){

 return async()=>new Response(
  JSON.stringify(body),
  {
   status,
   headers:{"Content-Type":"application/json"}
  }
 );
}

let aprovados=0;

async function teste(t,fn){
 await fn();
 aprovados++;
 console.log("APROVADO: "+t);
}

async function executar(){

 await teste(
  "Consulta nova exige finalidade exportar",
  async()=>{

   let chamadas=0;

   const resultado=await solicitar(
    "/teste",
    pedido,
    async(url,opcoes)=>{

     chamadas++;

     const u=new URL(url,"http://localhost");

     assert.equal(
      u.pathname,
      "/teste/api/ranking-efetivo"
     );

     assert.equal(
      u.searchParams.get("finalidade"),
      "exportar"
     );

     assert.equal(
      u.searchParams.get("mes"),
      "0"
     );

     assert.equal(
      opcoes.credentials,
      "same-origin"
     );

     assert.equal(opcoes.cache,"no-store");
     assert.equal(opcoes.redirect,"error");
     assert.equal(opcoes.method,"GET");

     return resposta(200)();
    }
   );

   assert.deepEqual(resultado,fixture);
   assert.equal(chamadas,1);
  }
 );

 await teste(
  "Sessao expirada impede exportacao",
  async()=>{

   await assert.rejects(
    ()=>solicitar("",pedido,resposta(401)),
    /sessão expirou/
   );
  }
 );

 await teste(
  "Permissao negada impede exportacao",
  async()=>{

   await assert.rejects(
    ()=>solicitar("",pedido,resposta(403)),
    /não possui autorização/
   );
  }
 );

 await teste(
  "Flag desabilitada ou erro impede exportacao",
  async()=>{

   for(const status of [422,500,503]){

    await assert.rejects(
     ()=>solicitar("",pedido,resposta(status)),
     /indisponível/
    );
   }
  }
 );

 await teste(
  "Nenhum fallback em erro de rede",
  async()=>{

   await assert.rejects(
    ()=>solicitar("",pedido,async()=>{
     throw new Error("Falha de rede");
    }),
    /Falha de rede/
   );
  }
 );

 await teste(
  "Rejeita escopo adulterado e posicoes",
  async()=>{

   for(const alteracao of [
    {rankingOficial:true},
    {escopo:"corporativo-global"},
    {linhas:[{posicao:1}]},
    {filiais:undefined},
    {mes:1}
   ]){

    await assert.rejects(
     ()=>solicitar(
      "",
      pedido,
      resposta(200,{
       ...fixture,...alteracao
      })
     ),
     /inconsistente/
    );
   }
  }
 );

 await teste(
  "Rejeita periodo diferente do solicitado",
  async()=>{

   await assert.rejects(
    ()=>solicitar(
     "",
     {...pedido,periodo:"anual"},
     resposta(200)
    ),
    /período recebido/
   );
  }
 );

 await teste(
  "Suporta ciclos e anual",
  async()=>{

   for(const periodo of [
    "ciclo1","ciclo2","ciclo3","anual"
   ]){

    const r=await solicitar(
     "",
     {...pedido,periodo},
     resposta(200,{
      ...fixture,periodo
     })
    );

    assert.equal(r.periodo,periodo);
   }
  }
 );

 await teste(
  "Solicitacoes invalidas nao consultam API",
  async()=>{

   let chamadas=0;

   for(const alteracao of [
    {mes:12},
    {mes:-1},
    {mes:0.5},
    {periodo:"outro"},
    {formato:"csv"}
   ]){

    await assert.rejects(
     ()=>solicitar(
      "",
      {...pedido,...alteracao},
      async()=>{
       chamadas++;
       return resposta(200)();
      }
     ),
     /inválida/
    );
   }

   assert.equal(chamadas,0);
  }
 );

 await teste(
  "Limites de geracao preservam estabilidade",
  ()=>{

   limite("xlsx",1000);
   limite("pdf",240);

   assert.throws(
    ()=>limite("xlsx",1001),
    /excede 1000/
   );

   assert.throws(
    ()=>limite("pdf",241),
    /excede 240/
   );

   assert.throws(
    ()=>limite("pdf",0),
    /Nenhuma avaliação/
   );

   assert.throws(
    ()=>limite("xlsx",-1),
    /inválida/
   );
  }
 );

 await teste(
  "Nomes dos arquivos preservam periodo e formato",
  ()=>{

   assert.equal(
    nome(pedido),
    "previa-excelencia-2027-01.xlsx"
   );

   assert.equal(
    nome({
     ...pedido,
     periodo:"anual",
     formato:"pdf"
    }),
    "previa-excelencia-2027-anual.pdf"
   );
  }
 );

 console.log(
  aprovados+" testes de solicitacao de exportacao aprovados."
 );
}

executar().catch(e=>{
 console.error(e);
 process.exitCode=1;
});
