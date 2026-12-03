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
 validarRespostaIndicadores:validar,
 consultarIndicadoresEfetivos:consultar,
 caminhoEvolucao:caminho
}=require("../src/lib/consultar-indicadores-efetivos.ts");

const {
 categorias,
 meses
}=require("../src/lib/calculo-ranking.ts");

const pedido={
 periodo:"mensal",
 mes:0
};

function fixture(){

 return {

  escopo:"filiais-autorizadas",
  rankingOficial:false,
  periodo:"mensal",
  mes:0,
  filtros:{},

  resumo:{
   participantes:3,
   avaliados:2,
   elegiveis:1,
   inelegiveis:1,
   pendentes:1,
   media:50
  },

  segmentos:categorias.map((nome,i)=>({

   nome,

   media:i===0?50:null,

   participantes:i===0?3:0,
   avaliados:i===0?2:0,
   pendentes:i===0?1:0,
   inelegiveis:i===0?1:0
  })),

  evolucaoMensal:meses.map((rotulo,mes)=>({

   rotulo,
   mes,
   media:mes===0?50:mes===2?0:null,
   participantes:3,
   avaliados:mes===0?2:mes===2?1:0
  })),

  filiais:[
   {id:"f1",nome:"Filial Fictícia A"}
  ],

  avisos:["Prévia não oficial."]
 };
}

let aprovados=0;

async function teste(t,fn){

 await fn();
 aprovados++;

 console.log("APROVADO: "+t);
}

function resposta(status,dados=fixture()){

 return async()=>new Response(
  JSON.stringify(dados),
  {status}
 );
}

async function executar(){

 await teste(
  "Resposta valida preserva zero e ausencia",
  ()=>{

   const r=validar(fixture(),pedido);

   assert.equal(r.evolucaoMensal[2].media,0);
   assert.equal(r.evolucaoMensal[1].media,null);
  }
 );

 await teste(
  "Rejeita escopo oficial e periodo incorreto",
  ()=>{

   for(const alteracao of [
    {rankingOficial:true},
    {escopo:"global"},
    {periodo:"anual"},
    {mes:2}
   ]){

    assert.throws(
     ()=>validar(
      {...fixture(),...alteracao},
      pedido
     ),
     /inconsistente/
    );
   }
  }
 );

 await teste(
  "Rejeita contagens inconsistentes",
  ()=>{

   const f=fixture();

   f.resumo.avaliados=3;

   assert.throws(
    ()=>validar(f,pedido),
    /Resumo/
   );
  }
 );

 await teste(
  "Rejeita media fora da escala",
  ()=>{

   const f=fixture();

   f.resumo.media=101;

   assert.throws(
    ()=>validar(f,pedido),
    /Resumo/
   );
  }
 );

 await teste(
  "Rejeita segmento duplicado",
  ()=>{

   const f=fixture();

   f.segmentos[1].nome=f.segmentos[0].nome;

   assert.throws(
    ()=>validar(f,pedido),
    /Segmentos/
   );
  }
 );

 await teste(
  "Rejeita totais divergentes entre segmentos e resumo",
  ()=>{

   const f=fixture();

   f.segmentos[0].participantes=4;
   f.segmentos[0].pendentes=2;

   assert.throws(
    ()=>validar(f,pedido),
    /Totais/
   );
  }
 );

 await teste(
  "Rejeita segmento com dados apos segmentos vazios",
  ()=>{

   const f=fixture();

   f.segmentos.reverse();

   assert.throws(
    ()=>validar(f,pedido),
    /Ordenação/
   );
  }
 );

 await teste(
  "Rejeita evolucao incompleta",
  ()=>{

   const f=fixture();

   f.evolucaoMensal.pop();

   assert.throws(
    ()=>validar(f,pedido),
    /Evolução/
   );
  }
 );

 await teste(
  "Rejeita meses fora da sequencia",
  ()=>{

   const f=fixture();

   f.evolucaoMensal[3].mes=4;

   assert.throws(
    ()=>validar(f,pedido),
    /Evolução/
   );
  }
 );

 await teste(
  "Rejeita resposta com linhas nominais",
  ()=>{

   assert.throws(
    ()=>validar(
     {...fixture(),linhas:[]},
     pedido
    ),
    /nominal/
   );
  }
 );

 await teste(
  "Filtros retornados devem corresponder aos solicitados",
  ()=>{

   assert.throws(
    ()=>validar(
     fixture(),
     {...pedido,filialId:"f1"}
    ),
    /inconsistente/
   );
  }
 );

 await teste(
  "Consulta utiliza finalidade indicadores e nao ranking",
  async()=>{

   const r=await consultar(
    "/teste",
    pedido,
    undefined,
    async(url,opcoes)=>{

     const u=new URL(url,"http://localhost");

     assert.equal(
      u.pathname,
      "/teste/api/ranking-efetivo"
     );

     assert.equal(
      u.searchParams.get("finalidade"),
      "indicadores"
     );

     assert.equal(opcoes.cache,"no-store");

     assert.equal(
      opcoes.credentials,
      "same-origin"
     );

     return resposta(200)();
    }
   );

   assert.equal(r.resumo.media,50);
  }
 );

 await teste(
  "Sessao ausente e autorizacao negada",
  async()=>{

   await assert.rejects(
    ()=>consultar(
     "",pedido,undefined,resposta(401)
    ),
    /sessão expirou/
   );

   await assert.rejects(
    ()=>consultar(
     "",pedido,undefined,resposta(403)
    ),
    /não autorizado/
   );
  }
 );

 await teste(
  "Indisponibilidade nao retorna dados ficticios",
  async()=>{

   await assert.rejects(
    ()=>consultar(
     "",pedido,undefined,resposta(503)
    ),
    /indisponíveis/
   );
  }
 );

 await teste(
  "Meses sem dados interrompem a linha",
  ()=>{

   const d=caminho([90,null,80,70]);

   assert.equal(
    (d.match(/M /g)||[]).length,
    2
   );

   assert.equal(
    (d.match(/L /g)||[]).length,
    1
   );
  }
 );

 await teste(
  "Score zero ocupa a base da escala",
  ()=>{

   assert.equal(
    caminho([0]),
    "M 24,141"
   );

   assert.equal(
    caminho([null,null]),
    ""
   );
  }
 );

 console.log(
  aprovados+" testes da interface de indicadores aprovados."
 );
}

executar().catch(e=>{
 console.error(e);
 process.exitCode=1;
});
