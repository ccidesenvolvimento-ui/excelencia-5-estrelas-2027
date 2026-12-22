"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {Client}=require("pg");
const root=path.resolve(__dirname,"../../..");
const gestor="93000000-0000-4000-8000-000000000001";
const alvo="93000000-0000-4000-8000-000000000002";
const filial="92000000-0000-4000-8000-000000000001";
const perm="Visão geral:Visualizar";
const cfg={host:"127.0.0.1",port:5432,database:"excelencia5_piloto"};
const espera=ms=>new Promise(r=>setTimeout(r,ms));
async function aguardarBloqueio(admin,pid){
 for(let i=0;i<100;i++){
  const {rows}=await admin.query("SELECT wait_event_type,wait_event FROM pg_stat_activity WHERE pid=$1",[pid]);
  if(rows[0]?.wait_event_type==="Lock"&&rows[0]?.wait_event==="advisory")return;
  await espera(20);
 }
 throw Error("Bloqueio transacional não observado");
}
async function main(){
 assert.equal(process.env.EUL03_CLUSTER_DESCARTAVEL,"SIM");
 const creds=JSON.parse(fs.readFileSync(process.env.EUL03_FIXTURE_JSON,"utf8"));
 const admin=new Client({...cfg,user:"postgres"});
 const ed=new Client({...cfg,user:"excelencia_usuarios_login_piloto",password:creds.gateway,ssl:{ca:fs.readFileSync(process.env.EUL03_PG_CA),servername:"postgres.piloto.example",rejectUnauthorized:true}});
 const rev=new Client({...cfg,user:"postgres"});
 try{
  await Promise.all([admin.connect(),ed.connect(),rev.connect()]);
  assert.equal((await admin.query("select current_setting('data_directory') dir")).rows[0].dir,process.env.EUL03_PGDATA);
  assert.equal((await ed.query("select current_user,session_user")).rows[0].current_user,"excelencia_usuarios_login_piloto");
  const estado=async()=>(await admin.query(`SELECT jsonb_build_object('nome',p.nome,'administrador',p.administrador,'ativo',p.ativo,'filiais',(SELECT jsonb_agg(filial_id ORDER BY filial_id) FROM public.filiais_usuario WHERE usuario_id=p.usuario_id),'permissoes',(SELECT jsonb_agg(permissao ORDER BY permissao) FROM public.permissoes_usuario WHERE usuario_id=p.usuario_id)) estado FROM public.perfis p WHERE usuario_id=$1`,[alvo])).rows[0].estado;
  const iniciar=async()=>{await ed.query("BEGIN");await ed.query("SET LOCAL ROLE excelencia_usuarios_gateway_piloto");await ed.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[gestor]);};
  const editar=(nome,antes)=>ed.query("SELECT excelencia_usuarios_privado_piloto.editar_usuario($1,$2,$3,$4,$5) AS resultado",[alvo,nome,[filial],[perm],JSON.stringify(antes)]);
  const retirar=()=>rev.query("DELETE FROM public.permissoes_usuario WHERE usuario_id=$1 AND permissao='Configurações:Editar'",[gestor]);
  const repor=()=>admin.query("INSERT INTO public.permissoes_usuario VALUES($1,'Configurações:Editar') ON CONFLICT DO NOTHING",[gestor]);
  const original=await estado();
  await iniciar();await editar("Edição concorrente sem proteção",original);await retirar();await ed.query("COMMIT");
  assert.equal((await estado()).nome,"Edição concorrente sem proteção");
  console.log("BASE REPROVADA: revogação confirmou antes do COMMIT da edição; edição persistiu.");
  await repor();await admin.query("UPDATE public.perfis SET nome=$1 WHERE usuario_id=$2",[original.nome,alvo]);await admin.query("DELETE FROM public.auditoria");
  await admin.query(fs.readFileSync(path.join(root,"db/piloto/usuarios/serializar-revogacao-edicao.sql"),"utf8"));
  await iniciar();await editar("Edição ordenada",original);
  let terminou=false;const pendente=retirar().then(()=>{terminou=true});
  await aguardarBloqueio(admin,rev.processID);
  assert.equal(terminou,false);
  await ed.query("COMMIT");await pendente;
  assert.equal((await estado()).nome,"Edição ordenada");
  console.log("CANDIDATA 1/4: revogação aguarda COMMIT quando edição tem a chave primeiro.");
  await repor();await admin.query("UPDATE public.perfis SET nome=$1 WHERE usuario_id=$2",[original.nome,alvo]);await admin.query("DELETE FROM public.auditoria");
  await rev.query("BEGIN");await retirar();
  await iniciar();const resultado=editar("Edição bloqueada",original).then(()=>null,e=>e.code);
  await aguardarBloqueio(admin,ed.processID);await rev.query("COMMIT");
  assert.equal(await resultado,"42501");await ed.query("ROLLBACK");
  assert.deepEqual(await estado(),original);
  assert.equal((await admin.query("SELECT count(*)::int n FROM public.auditoria")).rows[0].n,0);
  console.log("CANDIDATA 2/4: revogação ganha a chave; edição rejeitada, sem auditoria.");
  await repor();
  // Repetir com vínculo de identidade e revogação de filial, não só permissão.
  for(const [label,mutar,reverter] of [
   ["identidade",()=>rev.query("UPDATE excelencia_identidades_privado_piloto.vinculos SET ativo=false WHERE usuario_operacional_id=$1",[gestor]),()=>admin.query("UPDATE excelencia_identidades_privado_piloto.vinculos SET ativo=true WHERE usuario_operacional_id=$1",[gestor])],
   ["filial",()=>rev.query("DELETE FROM public.filiais_usuario WHERE usuario_id=$1 AND filial_id=$2",[gestor,filial]),()=>admin.query("INSERT INTO public.filiais_usuario VALUES($1,$2)",[gestor,filial])]
  ]){
   await rev.query("BEGIN");await mutar();await iniciar();const tentativa=editar("Edição bloqueada",original).then(()=>null,e=>e.code);
   await aguardarBloqueio(admin,ed.processID);await rev.query("COMMIT");assert.equal(await tentativa,"42501");await ed.query("ROLLBACK");assert.deepEqual(await estado(),original);await reverter();
   console.log("CANDIDATA: revogação de "+label+" antes da edição rejeitada (42501).");
  }
  assert.equal((await admin.query("SELECT count(*)::int n FROM public.auditoria")).rows[0].n,0);
  // O gateway não obtém escrita direta nem execução de funções não concedidas.
  await iniciar();
  await assert.rejects(ed.query("UPDATE public.perfis SET nome='não autorizado' WHERE usuario_id=$1",[alvo]),{code:"42501"});
  await ed.query("ROLLBACK");
  console.log("Papel restrito: UPDATE direto bloqueado.");
  // Repetir suíte original sem alteração após candidata.
  admin.on("notice",n=>{if(n.message.startsWith("APROVADO"))console.log(n.message)});
  const r=await admin.query(fs.readFileSync(path.join(root,"db/piloto/usuarios/testar-edicao-usuario.sql"),"utf8"));
  assert.deepEqual(r.flatMap(x=>x.rows).find(x=>Object.hasOwn(x,"aprovados")),{total_testes:"45",aprovados:"45",falhas:"0"});
  assert.equal((await admin.query("SELECT count(*)::int n FROM public.auditoria")).rows[0].n,0);
  console.log("45/45 após candidata; rollback confirmado.");
 }finally{await Promise.allSettled([ed.end(),rev.end(),admin.end()])}
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
