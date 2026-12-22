"use strict";
// HTTP real Next -> TLS GoTrue -> TLS PostgreSQL com papéis restritos.
// A identidade operacional usa contrato mínimo de fixture, nunca dados reais.
const assert=require("node:assert/strict"),fs=require("node:fs"),crypto=require("node:crypto");
const {Client}=require("pg");
const origen="https://app.excelencia-piloto.example";
const app="http://127.0.0.1:39872";
const api="/api/administracao/usuarios";
const id=i=>"93000000-0000-4000-8000-00000000000"+i;
const filial=i=>"92000000-0000-4000-8000-00000000000"+i;
const senha="Ficticia!Teste2026";
const email=i=>"eul03-"+i+"@example.test";
let count=0;
function ok(label){console.log("APROVADO HTTP",++count,label)}
function jwt(secret){
 const enc=o=>Buffer.from(JSON.stringify(o)).toString("base64url");
 const v=enc({alg:"HS256",typ:"JWT"})+"."+enc({role:"service_role",exp:Math.floor(Date.now()/1000)+600});
 return v+"."+crypto.createHmac("sha256",secret).update(v).digest("base64url");
}
async function req(method,path,cookie,payload,origin=origen){
 const r=await fetch(app+path,{method,headers:{origin,"sec-fetch-site":"same-origin","content-type":"application/json",...(cookie?{cookie}:{})},...(payload?{body:JSON.stringify(payload)}:{}),redirect:"manual",signal:AbortSignal.timeout(20000)});
 let d;try{d=await r.json()}catch{d={}}
 return {status:r.status,data:d,cookies:r.headers.getSetCookie()};
}
async function login(i,esperado=200){
 const r=await req("POST","/api/auth/piloto/login",null,{email:email(i),senha});
 assert.equal(r.status,esperado,"login "+i+": "+JSON.stringify(r.data));
 if(esperado!==200)return null;
 assert.ok(r.cookies.some(c=>c.includes("__Host-excelencia-piloto-access")&&c.includes("HttpOnly")&&c.includes("Secure")));
 return r.cookies.map(c=>c.split(";")[0]).join("; ");
}
async function main(){
 assert.equal(process.env.EUL03_CLUSTER_DESCARTAVEL,"SIM");
 const secret=JSON.parse(fs.readFileSync(process.env.EUL03_AUTH_SECRETS,"utf8")).jwt;
 const admin=new Client({host:"127.0.0.1",port:5432,user:"postgres",database:"excelencia5_piloto"});
 await admin.connect();
 try{
  assert.equal((await admin.query("select current_setting('data_directory') dir")).rows[0].dir,process.env.EUL03_PGDATA);
  // Só executar numa Auth descartável recém-inicializada. Nenhuma senha ou JWT persistidos/registrados.
  const listado=await fetch("http://127.0.0.1:9999/admin/users",{headers:{authorization:"Bearer "+jwt(secret)}});
  assert.ok(listado.ok);
  const existentes=(await listado.json()).users;
  assert.ok(Array.isArray(existentes)&&existentes.every(u=>Array.from({length:7},(_,i)=>email(i+1)).includes(u.email)),"Auth deve conter exclusivamente usuários da fixture");
  for(const u of existentes){
   const d=await fetch("http://127.0.0.1:9999/admin/users/"+u.id,{method:"DELETE",headers:{authorization:"Bearer "+jwt(secret)}});
   assert.ok(d.ok,"Limpeza de identidade fictícia falhou");
  }
  for(let i=1;i<=7;i++){
   const r=await fetch("http://127.0.0.1:9999/admin/users",{method:"POST",headers:{authorization:"Bearer "+jwt(secret),"content-type":"application/json"},body:JSON.stringify({email:email(i),password:senha,email_confirm:true,role:"authenticated"})});
   const u=await r.json();assert.ok(r.ok&&u.id,"criação Auth fictícia "+i+": "+r.status+" "+(u.msg||u.message||""));
   await admin.query("UPDATE excelencia_identidades_privado_piloto.vinculos SET auth_usuario_id=$1 WHERE usuario_operacional_id=$2",[u.id,id(i)]);
  }
  const diag=await fetch("http://127.0.0.1:9999/token?grant_type=password",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:email(1),password:senha})});
  const dj=await diag.json();
  assert.equal(diag.status,200);
  const cl=JSON.parse(Buffer.from(dj.access_token.split(".")[1],"base64url").toString());
  console.log("Contrato token: ",JSON.stringify({iss:cl.iss,aud:cl.aud,role:cl.role,is_anonymous:cl.is_anonymous,session_id:Boolean(cl.session_id),expiracao:cl.exp-cl.iat,usuarioRole:dj.user.role,usuarioAnonimo:dj.user.is_anonymous,confirmado:Boolean(dj.user.email_confirmed_at)}));
  const gestor=await login(1),comum=await login(3),restrito=await login(6);
  await login(5,403);ok("GoTrue autentica gestor/comum/gestor leitura; inativo recusado");
  const sem=await req("GET",api,null);assert.equal(sem.status,403);ok("consulta sem cookie recusada");
  assert.equal((await req("GET",api,comum)).status,403);ok("usuário comum não consulta gestão");
  const leitura=await req("GET",api,restrito);assert.equal(leitura.status,200);assert.deepEqual(leitura.data.autorizacoesEdicao,[]);ok("gestor sem Configurações:Editar não recebe capacidade");
  const lista=await req("GET",api,gestor);assert.equal(lista.status,200,"consulta gestor "+JSON.stringify(lista.data));
  assert.ok(lista.data.usuarios.some(u=>u.id===id(2)));assert.ok(!lista.data.usuarios.some(u=>u.id===id(3)));
  assert.deepEqual(lista.data.autorizacoesEdicao.map(x=>x.usuarioId),[id(2)]);ok("listagem e capacidade individual respeitam perfil/situação/escopo");
  const u=lista.data.usuarios.find(u=>u.id===id(2));
  const estado={nome:u.nome,administrador:u.administrador,ativo:u.ativo,filiais:u.filiais,permissoes:u.permissoes};
  const payload={usuarioId:id(2),nome:"Nome editado HTTP",filiais:[filial(2)],permissoes:["Visão geral:Visualizar","Ranking e relatórios:Visualizar"],estadoEsperado:estado};
  const negar=async(label,p,status=403,c=gestor,o=origen)=>{const r=await req("PATCH",api,c,p,o);assert.equal(r.status,status,label+" "+JSON.stringify(r.data));ok(label)};
  await negar("origem indevida recusada",payload,403,gestor,"https://externo.example");
  await negar("sem sessão recusada",payload,403,null);
  await negar("gestor somente leitura recusado",payload,403,restrito);
  await negar("autoedição recusada",{...payload,usuarioId:id(1)});
  await negar("outro administrador recusado",{...payload,usuarioId:id(4)});
  await negar("inativo recusado",{...payload,usuarioId:id(5)});
  await negar("usuário externo recusado",{...payload,usuarioId:id(3)});
  await negar("privilégio especial recusado",{...payload,usuarioId:id(7)});
  await negar("filial externa recusada",{...payload,filiais:[filial(3)]});
  await negar("filial inativa recusada",{...payload,filiais:[filial(4)]});
  await negar("permissão não possuída recusada",{...payload,permissoes:["Pendências:Visualizar"]});
  await negar("permissão administrativa recusada",{...payload,permissoes:["Configurações:Editar"]},400);
  for(const x of [{email:"invalido@example.test"},{senha:"Inválida123!"},{administrador:true},{ativo:false}]){
   await negar("campo proibido "+Object.keys(x)[0],{...payload,...x},400);
  }
  assert.equal((await admin.query("select count(*)::int n from public.auditoria")).rows[0].n,0);ok("rejeições sem gravação na auditoria");
  const feito=await req("PATCH",api,gestor,payload);assert.equal(feito.status,200,JSON.stringify(feito.data));assert.equal(feito.data.alterado,true);ok("alteração autorizada de nome, filiais e permissões");
  const novo=(await req("GET",api,gestor)).data.usuarios.find(u=>u.id===id(2));assert.equal(novo.nome,payload.nome);assert.deepEqual(novo.filiais,payload.filiais);assert.deepEqual([...novo.permissoes].sort(),[...payload.permissoes].sort());
  const hist=await admin.query("SELECT usuario_id,registro_id,acao,antes,depois FROM public.auditoria");assert.equal(hist.rows.length,1);assert.equal(hist.rows[0].usuario_id,id(1));assert.equal(hist.rows[0].registro_id,id(2));assert.equal(hist.rows[0].acao,"edicao_usuario");assert.equal(hist.rows[0].antes.nome,estado.nome);assert.equal(hist.rows[0].depois.nome,payload.nome);ok("persistência GET e auditoria real antes/depois");
  await negar("estado antigo recusado",payload,409);
  const noChange={...payload,estadoEsperado:feito.data.estado};const no=await req("PATCH",api,gestor,noChange);assert.equal(no.status,200);assert.equal(no.data.alterado,false);ok("no-op não gera nova auditoria");
  const concorrentes=await Promise.all([req("PATCH",api,gestor,{...noChange,nome:"Concorrente A"}),req("PATCH",api,gestor,{...noChange,nome:"Concorrente B"})]);
  assert.deepEqual(concorrentes.map(r=>r.status).sort(),[200,409]);assert.equal((await admin.query("select count(*)::int n from public.auditoria")).rows[0].n,2);ok("PATCH concorrente: um sucesso e um conflito 409");
  const atual=(await req("GET",api,gestor)).data.usuarios.find(u=>u.id===id(2));
  const pedido={...payload,nome:"Não deve gravar",estadoEsperado:{nome:atual.nome,administrador:false,ativo:true,filiais:atual.filiais,permissoes:atual.permissoes}};
  await admin.query("DELETE FROM public.permissoes_usuario WHERE usuario_id=$1 AND permissao='Configurações:Editar'",[id(1)]);
  await negar("revogação do gestor após consulta recusada",pedido);
  await admin.query("INSERT INTO public.permissoes_usuario VALUES($1,'Configurações:Editar')",[id(1)]);
  await admin.query("REVOKE EXECUTE ON FUNCTION excelencia_usuarios_privado_piloto.editar_usuario(uuid,text,uuid[],text[],jsonb) FROM excelencia_usuarios_gateway_piloto");
  assert.deepEqual((await req("GET",api,gestor)).data.autorizacoesEdicao,[]);await negar("função sem EXECUTE: edição recusada",pedido);
  await admin.query("GRANT EXECUTE ON FUNCTION excelencia_usuarios_privado_piloto.editar_usuario(uuid,text,uuid[],text[],jsonb) TO excelencia_usuarios_gateway_piloto");
  // Interceptar de forma observável o PATCH no advisory lock do PostgreSQL, sem mocks do servidor.
  await admin.query("BEGIN");await admin.query("SELECT pg_advisory_xact_lock(2027,151131)");
  const emCurso=req("PATCH",api,gestor,pedido);let bloqueou=false;
  for(let i=0;i<200;i++){await admin.query("SELECT pg_stat_clear_snapshot()");const r=await admin.query("SELECT count(*)::int n FROM pg_stat_activity WHERE application_name='excelencia_usuarios_piloto' AND wait_event='advisory'");if(r.rows[0].n){bloqueou=true;break}await new Promise(r=>setTimeout(r,25))}
  assert.ok(bloqueou,"PATCH aguardando lock após revalidação");
  await admin.query("DELETE FROM public.permissoes_usuario WHERE usuario_id=$1 AND permissao='Configurações:Editar'",[id(1)]);await admin.query("COMMIT");
  const r=await emCurso;assert.equal(r.status,403,JSON.stringify(r.data));ok("revogação PostgreSQL concorrente após última validação HTTP bloqueia PATCH");
  await admin.query("INSERT INTO public.permissoes_usuario VALUES($1,'Configurações:Editar')",[id(1)]);
  assert.equal((await req("POST",api,gestor,{nome:"Não criar"})).status,503);const del=await req("DELETE",api,gestor,null);assert.ok([403,405].includes(del.status));ok("criação desligada no laboratório; DELETE indisponível");
  assert.equal((await admin.query("select count(*)::int n from public.auditoria")).rows[0].n,2);
  // Revogação de sessão NO AUTH, em banco separado, após a última consulta de sessão.
  await admin.query("BEGIN");await admin.query("SELECT pg_advisory_xact_lock(2027,151131)");
  const sessaoEmCurso=req("PATCH",api,gestor,pedido);bloqueou=false;
  for(let i=0;i<200;i++){await admin.query("SELECT pg_stat_clear_snapshot()");const q=await admin.query("SELECT count(*)::int n FROM pg_stat_activity WHERE application_name='excelencia_usuarios_piloto' AND wait_event='advisory'");if(q.rows[0].n){bloqueou=true;break}await new Promise(r=>setTimeout(r,25))}
  assert.ok(bloqueou,"PATCH aguardando lock após revalidação");
  const logout=await req("POST","/api/auth/piloto/logout",gestor,{});assert.equal(logout.status,200,JSON.stringify(logout.data));assert.equal(logout.data.revogacaoConfirmada,true);await admin.query("COMMIT");
  const concluiu=await sessaoEmCurso;
  assert.equal(concluiu.status,403,"Revogação Auth durante PATCH exige rollback");
  ok("logout concorrente no Auth após validação inicial: rollback 403");
  const replay=await req("GET",api,gestor);assert.equal(replay.status,403);ok("cookie anterior após logout rejeitado");
  assert.equal((await admin.query("select count(*)::int n from public.auditoria")).rows[0].n,2,"revogação Auth não produziu auditoria de sucesso");ok("revogação Auth sem gravação/auditoria adicional");
  console.log("TOTAL HTTP aprovados:",count,"; permanece risco residual entre última resposta Auth e COMMIT em bancos separados.");
 }finally{await admin.query("ROLLBACK").catch(()=>{});await admin.end()}
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
