"use strict";
// Criação exclusiva de um banco Auth novo e descartável no mesmo cluster local,
// mas separado do banco operacional fictício. Nunca reutilizar banco ou credencial.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {Client}=require("pg");
async function main(){
 assert.equal(process.env.EUL03_CLUSTER_DESCARTAVEL,"SIM");
 const runtime=fs.realpathSync(process.env.EUL03_RUNTIME);
 assert.equal(fs.realpathSync(process.env.EUL03_PGDATA),path.join(runtime,"data"));
 const dest=path.join(runtime,"auth-secrets.json");
 assert.equal(fs.existsSync(dest),false,"Exige configuração Auth nova");
 const cfg={host:"127.0.0.1",port:5432,user:"postgres",database:"postgres"};
 const c=new Client(cfg);await c.connect();
 const cred={password:crypto.randomBytes(32).toString("hex"),jwt:crypto.randomBytes(48).toString("hex")};
 try{
  const r=(await c.query("select current_setting('data_directory') dir,current_setting('server_version_num')::int v")).rows[0];
  assert.equal(r.dir,process.env.EUL03_PGDATA);assert.ok(r.v>=170000&&r.v<180000);
  assert.equal((await c.query("select count(*)::int n from pg_database where datname='eul03_auth_descartavel'")).rows[0].n,0);
  await c.query("CREATE ROLE supabase_auth_admin LOGIN PASSWORD '"+cred.password+"'");
  await c.query("CREATE DATABASE eul03_auth_descartavel OWNER supabase_auth_admin");
 }finally{await c.end()}
 const a=new Client({...cfg,database:"eul03_auth_descartavel"});await a.connect();
 try{
  await a.query("CREATE SCHEMA auth AUTHORIZATION supabase_auth_admin; ALTER ROLE supabase_auth_admin IN DATABASE eul03_auth_descartavel SET search_path TO auth,public");
 }finally{await a.end()}
 fs.writeFileSync(dest,JSON.stringify(cred),{mode:0o600,flag:"wx"});
 console.log("Banco Auth descartável criado; segredo gerado fora do repositório.");
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
