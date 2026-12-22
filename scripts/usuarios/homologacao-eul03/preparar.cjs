"use strict";
// Apenas cluster local descartável iniciado pelo executor. Nunca use um cluster existente.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {Client}=require("pg");
const root=path.resolve(__dirname,"../../..");
const dbName="excelencia5_piloto";
const cfg={host:"127.0.0.1",port:5432,user:"postgres",database:"postgres"};
function segredo(){return crypto.randomBytes(32).toString("hex")}
async function main(){
 assert.equal(process.env.EUL03_CLUSTER_DESCARTAVEL,"SIM");
 assert.ok(process.env.EUL03_FIXTURE_JSON,"Informar arquivo de saída fora do repo");
 const admin=new Client(cfg); await admin.connect();
 try{
  const r=(await admin.query("select current_setting('server_version_num')::int v, inet_server_addr()::text ip, current_setting('data_directory') dir")).rows[0];
  assert.equal(r.ip,"127.0.0.1/32"); assert.ok(r.v>=170000&&r.v<180000);
  assert.equal(r.dir,process.env.EUL03_PGDATA);
  assert.equal((await admin.query("select count(*)::int n from pg_database where datname=$1",[dbName])).rows[0].n,0,"Exige banco novo");
  await admin.query("CREATE DATABASE "+dbName);
 }finally{await admin.end()}
 const c=new Client({...cfg,database:dbName});await c.connect();
 c.on("notice",n=>{if(n.message.startsWith("APROVADO"))console.log(n.message)});
 const sql=p=>c.query(fs.readFileSync(path.join(root,p),"utf8"));
 const creds={gateway:segredo(),leitor:segredo(),resolvedor:segredo()};
 try{
  for(const p of ["db/homologacao/00_compatibilidade_supabase.sql","db/homologacao/29_auth_uid_apenas_ci.sql","supabase/migrations/20261029000100_base_inicial.sql","supabase/migrations/20261106000100_rls_filiais_leitura.sql","scripts/usuarios/homologacao-eul03/fixture.sql","db/piloto/usuarios/criar-usuario.sql","db/piloto/usuarios/consultar-usuarios.sql","db/piloto/usuarios/papeis-administrativos.sql","db/piloto/usuarios/controle-cadastros.sql","db/piloto/usuarios/coordenar-cadastro.sql","db/piloto/usuarios/proprietario-restrito.sql"]){
   console.log("Aplicando",p); await sql(p);
  }
  for(const [name,role,key,readonly] of [["excelencia_usuarios_login_piloto","excelencia_usuarios_gateway_piloto","gateway",false],["excelencia_leitor_login_piloto","excelencia_notas_leitor_piloto","leitor",true],["excelencia_identidade_login_piloto","excelencia_identidade_resolvedor_piloto","resolvedor",true]]){
    await c.query(`CREATE ROLE ${name} LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS PASSWORD '${creds[key]}'; GRANT ${role} TO ${name} WITH INHERIT FALSE, SET TRUE; ALTER ROLE ${name} SET default_transaction_read_only = ${readonly?"on":"off"}; ALTER ROLE ${name} SET row_security=on;`);
  }
  await sql("db/piloto/usuarios/editar-usuario.sql");
  const result=await sql("db/piloto/usuarios/testar-edicao-usuario.sql");
  const checks=result.flatMap(x=>x.rows).find(x=>Object.hasOwn(x,"aprovados"));
  assert.deepEqual(checks,{total_testes:"45",aprovados:"45",falhas:"0"});
  assert.equal((await c.query("select count(*)::int n from public.auditoria")).rows[0].n,0);
  console.log("45/45 — rollback confirmado; nenhuma auditoria residual.");
  // Não aplicar esta concessão no operacional: somente no banco acabado de criar.
  await c.query("GRANT EXECUTE ON FUNCTION excelencia_usuarios_privado_piloto.editar_usuario(uuid,text,uuid[],text[],jsonb) TO excelencia_usuarios_gateway_piloto");
  fs.writeFileSync(process.env.EUL03_FIXTURE_JSON,JSON.stringify(creds),{mode:0o600,flag:"wx"});
 }finally{await c.end()}
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
