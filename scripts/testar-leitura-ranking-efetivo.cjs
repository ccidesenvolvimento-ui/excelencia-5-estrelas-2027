// Stage 2: consulta autenticada integral (somente fixtures fictícias em memória).
const assert=require("node:assert/strict");
const fs=require("node:fs");
const Module=require("node:module");
const ts=require("typescript");
const originalLoad=Module._load;
const originalTs=Module._extensions[".ts"];
let cliente=null;
const contextoValido = () => ({
 usuarioId: "fake",
 nome: "Usuario ficticio",
 administrador: false,
 filiais: ["f1"],
 permissoes: ["Ranking e relatórios:Visualizar"]
});

let contextoCorporativo = contextoValido();

Module._extensions[".ts"]=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,"utf8"),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
}).outputText,file);
Module._load=function(name,parent,isMain){

  // Simular exclusivamente o modo legado nestas regressoes.
  // Nenhuma conexao Auth ou PostgreSQL real sera utilizada.

  if (name === "@/lib/supabase/contexto-auth-piloto-servidor") {
    return {
      ambienteAuthPilotoSelecionado: () => false,
    };
  }

  if (name === "@/lib/supabase/http-auth-piloto-servidor") {
    return {
      ambienteHttpAuthPilotoValido: () => false,
    };
  }

 if(name==="server-only")return {};
 if(name==="@/lib/supabase/autorizacao-servidor"){
  return {
   obterContextoCorporativo: async()=>contextoCorporativo,
   possuiPermissaoCorporativa: (contexto,permissao)=>
    !!contexto &&
    contexto.filiais.length>0 &&
    contexto.permissoes.includes(permissao)
  };
 }

 if(name==="@/lib/supabase/sessao-servidor")return {criarClienteAutenticadoServidor:async()=>cliente};
 if(name==="@/lib/calculo-ranking")return originalLoad.call(this,"../lib/calculo-ranking.ts",parent,isMain);
 if(name==="@/lib/dominio-rh-temporal")return originalLoad.call(this,"../lib/dominio-rh-temporal.ts",parent,isMain);
 if(name==="@/lib/conciliacao-seguranca")return originalLoad.call(this,"../lib/conciliacao-seguranca.ts",parent,isMain);
 return originalLoad.call(this,name,parent,isMain);
};
const leitura=require("../src/server/consulta-ranking-efetivo.ts");
Module._load=originalLoad;
const pessoa={id:"p1",empresa_id:"e1",matricula:"TEST001",nome:"Teste fictício",filial_id:"f1",categoria_id:1,funcao:"Motorista",situacao_rh:"Ativo",participa_programa:true,categorizacao_status:"manual",desligado_manual:false,desligado_em:null};
const registro=(id="n1",nota=75,efetiva=90,possui_ajuste=true)=>({id,colaborador_id:"p1",competencia:"2027-10-01",estrela:"produtividade",nota,nota_efetiva:efetiva,possui_ajuste});
let contador=0;
function teste(t,fn){return Promise.resolve().then(fn).then(()=>{contador++;console.log("✓ "+t)})}
function fonteDe(tabelas,{falhar=null}={}){
 return (tabela,colunas)=>({
  idsAutorizados:null,
  in(coluna,valores){
   assert.equal(coluna,"id");
   this.idsAutorizados=new Set(valores);
   return this;
  },
  order(_col,_op){return this},
  async range(a,b){
   if(tabela===falhar)return {data:null,error:{message:"RLS / falha"}};
   const registros=tabelas[tabela]??[];
   const rows=this.idsAutorizados
    ? registros.filter(r=>this.idsAutorizados.has(r.id))
    : registros;
   return {data:rows.slice(a,b+1),error:null};
  }
 });
}
async function executar(){
 await teste("Projeção preserva original e efetiva",()=>{
  const [x]=leitura.prepararRegistros([registro()],[pessoa]);
  assert.equal(x.registro.original,75);assert.equal(x.registro.efetiva,90);assert.equal(x.registro.ajustada,true);
 });
 await teste("Zero válido não vira ausência",()=>{
  const [x]=leitura.prepararRegistros([registro("n2",75,0,true)],[pessoa]);
  assert.equal(x.registro.efetiva,0);
 });
 await teste("RLS não pode retornar colaborador inexistente",()=>{
  assert.throws(()=>leitura.prepararRegistros([registro()],[]),/não autorizados/);
 });
 await teste("Duplicação de notas por competência é rejeitada",()=>{
  assert.throws(()=>leitura.prepararRegistros([registro("n1"),registro("n2")],[pessoa]),/duplicada/);
 });
 await teste("Ausência de ajuste não pode mudar a nota",()=>{
  assert.throws(()=>leitura.prepararRegistros([registro("n3",75,80,false)],[pessoa]),/sem ajuste/);
 });
 await teste("Segurança não admite correção nem valor fora de 0 ou 100",()=>{
  assert.throws(()=>leitura.prepararRegistros([{...registro(),estrela:"seguranca"}],[pessoa]),/Segurança/);
  assert.throws(()=>leitura.prepararRegistros([{...registro(),estrela:"seguranca",nota:75,nota_efetiva:75,possui_ajuste:false}],[pessoa]),/Segurança/);
 });
 await teste("Paginação completa com mais de 500 linhas sem truncar",async()=>{
  const rows=Array.from({length:1001},(_,i)=>({id:"n"+i}));
  const all=await leitura.lerTodasPaginas(fonteDe({notas:rows}),"notas","id");
  assert.equal(all.length,1001);
 });
 await teste("Falha na página posterior não produz lista parcial",async()=>{
  const rows=Array.from({length:500},(_,i)=>({id:"n"+i}));
  let chamadas=0;
  const f=()=>({order(){return this},async range(a,b){chamadas++;return chamadas===2?{error:{message:"erro"},data:null}:{data:rows.slice(a,b+1),error:null}}});
  await assert.rejects(()=>leitura.lerTodasPaginas(f,"notas","id"),/incompleta/);
 });
 await teste("Paginação rejeita IDs repetidos",async()=>{
  await assert.rejects(()=>leitura.lerTodasPaginas(fonteDe({notas:[{id:"x"},{id:"x"}]}),"notas","id"),/duplicado/);
 });
 await teste("Bloqueio sem flag é fail closed",async()=>{
  delete process.env.EXCELENCIA_AUTH_GUARD_ENABLED;
  delete process.env.EXCELENCIA_RANKING_PREVIA_ENABLED;
  process.env.EXCELENCIA_AJUSTES_API_ENABLED="true";

  await assert.rejects(
   ()=>leitura.consultarBaseRankingEfetivo(),
   /desabilitada/
  );

  process.env.EXCELENCIA_AUTH_GUARD_ENABLED="true";

  await assert.rejects(
   ()=>leitura.consultarBaseRankingEfetivo(),
   /desabilitada/
  );

  process.env.EXCELENCIA_RANKING_PREVIA_ENABLED="true";

  delete process.env.EXCELENCIA_AUTH_GUARD_ENABLED;

  await assert.rejects(
   ()=>leitura.consultarBaseRankingEfetivo(),
   /desabilitada/
  );
 });
 await teste("SSR autenticado consulta integral RLS, sem ranking global",async()=>{
  process.env.EXCELENCIA_AUTH_GUARD_ENABLED="true";
  process.env.EXCELENCIA_RANKING_PREVIA_ENABLED="true";
  process.env.EXCELENCIA_AJUSTES_API_ENABLED="false";
  const tabelas={
   notas_mensais_efetivas:[registro(),{...registro("n2026"),competencia:"2026-10-01"}],
   colaboradores:[pessoa],
   categorias:[{id:1,nome:"Florestal"}],
   filiais:[
    {id:"f1",nome:"Filial Fictícia A"},
    {id:"externa",nome:"Filial não autorizada"}
   ]
  };
  cliente={
   auth:{async getUser(){return {data:{user:{id:"fake"}},error:null}}},
   from(tabela){return {select(colunas){return fonteDe(tabelas)(tabela,colunas)}}}
  };
  const result=await leitura.consultarBaseRankingEfetivo();
  assert.equal(result.registros.length,1);
  assert.deepEqual(result.filiais,[
   {id:"f1",nome:"Filial Fictícia A"}
  ]);
  assert.equal(result.registros[0].registro.efetiva,90);
  assert.equal(result.escopo,"filiais-autorizadas");
  assert.equal(result.rankingOficial,false);
  assert.ok(result.alertas.some(x=>x.includes("admissão")));
 });
 await teste("Sessão ausente bloqueia consulta",async()=>{
  cliente={auth:{async getUser(){return {data:{user:null},error:null}}}};
  await assert.rejects(()=>leitura.consultarBaseRankingEfetivo(),/não autenticada/);
 });

 await teste(
  "Autorizacao corporativa invalida bloqueia leitura de notas",
  async()=>{
   const cenarios=[
    null,
    {...contextoValido(),permissoes:[]},
    {...contextoValido(),filiais:[]},
    {...contextoValido(),usuarioId:"outro"},
    {...contextoValido(),administrador:true,permissoes:[]},
    {...contextoValido(),permissoes:["RH0034:Visualizar"]}
   ];

   let consultas=0;

   cliente={
    auth:{
     async getUser(){
      return {data:{user:{id:"fake"}},error:null};
     }
    },
    from(){
     consultas++;
     throw new Error("Consulta indevida");
    }
   };

   for(const contexto of cenarios){
    contextoCorporativo=contexto;

    await assert.rejects(
     ()=>leitura.consultarBaseRankingEfetivo(),
     /não autorizado/
    );
   }

   assert.equal(consultas,0);
   contextoCorporativo=contextoValido();
  }
 );

 await teste(
  "Dados externos ao escopo de filiais bloqueiam a resposta",
  async()=>{
   contextoCorporativo=contextoValido();

   const tabelas={
    colaboradores:[
     {...pessoa,filial_id:"filial-externa"}
    ],
    categorias:[{id:1,nome:"Florestal"}],
    notas_mensais_efetivas:[registro()]
   };

   cliente={
    auth:{
     async getUser(){
      return {data:{user:{id:"fake"}},error:null};
     }
    },
    from(tabela){
     return {
      select(colunas){
       return fonteDe(tabelas)(tabela,colunas);
      }
     };
    }
   };

   await assert.rejects(
    ()=>leitura.consultarBaseRankingEfetivo(),
    /Escopo de filiais inconsistente/
   );
  }
 );

 await teste(
  "Filial utilizada sem cadastro nominal bloqueia resposta",
  async()=>{

   contextoCorporativo=contextoValido();

   const tabelas={
    colaboradores:[pessoa],
    categorias:[{id:1,nome:"Florestal"}],
    notas_mensais_efetivas:[registro()],
    filiais:[]
   };

   cliente={
    auth:{
     async getUser(){
      return {data:{user:{id:"fake"}},error:null};
     }
    },
    from(tabela){
     return {
      select(colunas){
       return fonteDe(tabelas)(tabela,colunas);
      }
     };
    }
   };

   await assert.rejects(
    ()=>leitura.consultarBaseRankingEfetivo(),
    /Identificação nominal da filial ausente/
   );
  }
 );

 await teste(
  "Falha na leitura nominal impede resposta parcial",
  async()=>{

   contextoCorporativo=contextoValido();

   const tabelas={
    colaboradores:[pessoa],
    categorias:[{id:1,nome:"Florestal"}],
    notas_mensais_efetivas:[registro()],
    filiais:[{id:"f1",nome:"Filial Fictícia A"}]
   };

   cliente={
    auth:{
     async getUser(){
      return {data:{user:{id:"fake"}},error:null};
     }
    },
    from(tabela){
     return {
      select(colunas){
       return fonteDe(
        tabelas,
        {falhar:"filiais"}
       )(tabela,colunas);
      }
     };
    }
   };

   await assert.rejects(
    ()=>leitura.consultarBaseRankingEfetivo(),
    /Consulta incompleta: filiais/
   );
  }
 );

 await teste(
  "Exportacao exige permissao adicional antes de consultar notas",
  async()=>{

   const cenarios=[
    contextoValido(),
    {...contextoValido(),administrador:true},
    {
     ...contextoValido(),
     permissoes:["Ranking e relatórios:Exportar"]
    },
    {
     ...contextoValido(),
     permissoes:[
      "Ranking e relatórios:Visualizar",
      "RH0034:Exportar"
     ]
    }
   ];

   let consultas=0;

   cliente={
    auth:{
     async getUser(){
      return {
       data:{user:{id:"fake"}},
       error:null
      };
     }
    },
    from(){
     consultas++;
     throw new Error("Consulta indevida");
    }
   };

   try{

    for(const contexto of cenarios){

     contextoCorporativo=contexto;

     await assert.rejects(
      ()=>leitura.consultarBaseRankingEfetivo("exportar"),
      /não autorizad/
     );
    }

    assert.equal(consultas,0);

   }finally{

    contextoCorporativo=contextoValido();
   }
  }
 );

 await teste(
  "Exportacao autorizada preserva filiais e dados efetivos",
  async()=>{

   contextoCorporativo={
    ...contextoValido(),
    permissoes:[
     "Ranking e relatórios:Visualizar",
     "Ranking e relatórios:Exportar"
    ]
   };

   const tabelas={
    colaboradores:[pessoa],
    categorias:[{id:1,nome:"Florestal"}],
    notas_mensais_efetivas:[registro()],
    filiais:[
     {id:"f1",nome:"Filial Fictícia A"},
     {id:"externa",nome:"Filial externa"}
    ]
   };

   cliente={
    auth:{
     async getUser(){
      return {
       data:{user:{id:"fake"}},
       error:null
      };
     }
    },
    from(tabela){
     return {
      select(colunas){
       return fonteDe(tabelas)(tabela,colunas);
      }
     };
    }
   };

   try{

    const resultado=
     await leitura.consultarBaseRankingEfetivo("exportar");

    assert.equal(resultado.rankingOficial,false);
    assert.equal(resultado.escopo,"filiais-autorizadas");

    assert.deepEqual(
     resultado.filiais,
     [{id:"f1",nome:"Filial Fictícia A"}]
    );

    assert.equal(
     resultado.registros[0].registro.efetiva,
     90
    );

    // Revogacao da permissao precisa impedir
    // uma nova solicitacao de exportacao.

    contextoCorporativo=contextoValido();

    await assert.rejects(
     ()=>leitura.consultarBaseRankingEfetivo("exportar"),
     /Exportação do ranking não autorizada/
    );

    // Revogar exportacao nao impede visualizacao.

    const previa=
     await leitura.consultarBaseRankingEfetivo();

    assert.equal(previa.registros.length,1);

   }finally{

    contextoCorporativo=contextoValido();
   }
  }
 );

 await teste(
  "Finalidade desconhecida nao consulta o banco",
  async()=>{

   await assert.rejects(
    ()=>leitura.consultarBaseRankingEfetivo("outra"),
    /Finalidade/
   );
  }
 );

 await teste(
  "Indicadores exigem permissao propria da visao geral",
  async()=>{

   contextoCorporativo=contextoValido();

   let consultas=0;

   cliente={
    auth:{
     async getUser(){
      return {
       data:{user:{id:"fake"}},
       error:null
      };
     }
    },
    from(){
     consultas++;
     throw new Error("Consulta indevida");
    }
   };

   try{

    await assert.rejects(
     ()=>leitura.consultarBaseRankingEfetivo("indicadores"),
     /não autorizado/
    );

    assert.equal(consultas,0);

   }finally{

    contextoCorporativo=contextoValido();
   }
  }
 );

 await teste(
  "Visao geral pode consultar base sem permissao de ranking nominal",
  async()=>{

   contextoCorporativo={
    ...contextoValido(),
    permissoes:["Visão geral:Visualizar"]
   };

   const tabelas={
    colaboradores:[pessoa],
    categorias:[{id:1,nome:"Florestal"}],
    notas_mensais_efetivas:[registro()],
    filiais:[
     {id:"f1",nome:"Filial Fictícia A"},
     {id:"externa",nome:"Externa"}
    ]
   };

   cliente={
    auth:{
     async getUser(){
      return {
       data:{user:{id:"fake"}},
       error:null
      };
     }
    },
    from(tabela){
     return {
      select(colunas){
       return fonteDe(tabelas)(tabela,colunas);
      }
     };
    }
   };

   try{

    const base=
     await leitura.consultarBaseRankingEfetivo("indicadores");

    assert.equal(base.rankingOficial,false);

    assert.deepEqual(
     base.filiais,
     [{id:"f1",nome:"Filial Fictícia A"}]
    );

    await assert.rejects(
     ()=>leitura.consultarBaseRankingEfetivo(),
     /não autorizado/
    );

    await assert.rejects(
     ()=>leitura.consultarBaseRankingEfetivo("exportar"),
     /não autorizado/
    );

   }finally{

    contextoCorporativo=contextoValido();
   }
  }
 );

 console.log(contador+" verificações de consulta RLS concluídas.");
}
executar().catch(e=>{console.error(e);process.exitCode=1});
