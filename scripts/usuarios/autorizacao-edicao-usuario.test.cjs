"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {obterAutorizacoesEdicao,autorizarEdicao}=require("./autorizacao-edicao-usuario.cjs");
const G="93000000-0000-4000-8000-000000000001", U="93000000-0000-4000-8000-000000000002",
 F="92000000-0000-4000-8000-000000000001", X="92000000-0000-4000-8000-000000000002";
const V="Visão geral:Visualizar", E="Ranking e relatórios:Exportar";
function caso(){
 const contexto={usuarioId:G,administrador:true,filiais:[F],permissoes:["Configurações:Visualizar","Configurações:Editar",V]};
 const usuario={id:U,nome:"Conta fictícia",ativo:true,administrador:false,filiais:[F],permissoes:[V]};
 const dados={usuarios:[usuario],filiais:[{id:F},{id:X}],edicaoDisponivel:true};
 const entrada={usuarioId:U,nome:"Conta editada",filiais:[F],permissoes:[V],estadoEsperado:{nome:usuario.nome,ativo:true,administrador:false,filiais:[F],permissoes:[V]}};
 return {contexto,dados,entrada,usuario};
}
test("capacidade individual restringe filiais e permissões delegáveis",()=>{
 const {contexto,dados,entrada}=caso();
 assert.deepEqual(obterAutorizacoesEdicao(contexto,dados,true),[{usuarioId:U,filiais:[F],permissoes:[V]}]);
 assert.equal(autorizarEdicao(contexto,dados,entrada,true),true);
});
for (const [nome,mudar] of [
 ["flag desligada",c=>c.habilitada=false],
 ["função sem EXECUTE",c=>c.dados.edicaoDisponivel=false],
 ["disponibilidade desconhecida",c=>delete c.dados.edicaoDisponivel],
 ["usuário comum",c=>c.contexto.administrador=false],
 ["gestor sem editar",c=>c.contexto.permissoes.splice(1,1)],
 ["gestor sem visualizar",c=>c.contexto.permissoes.splice(0,1)],
 ["autoedição",c=>c.usuario.id=G],
 ["administrador alvo",c=>c.usuario.administrador=true],
 ["inativo",c=>c.usuario.ativo=false],
 ["alvo sem filial",c=>c.usuario.filiais=[]],
 ["filial fora do escopo do gestor",c=>c.usuario.filiais=[X]],
 ["filial inativa/ausente da consulta",c=>c.dados.filiais=[{id:X}]],
 ["permissão não possuída",c=>c.usuario.permissoes=[E]],
 ["permissão administrativa não delegável",c=>c.usuario.permissoes=["Configurações:Editar"]],
 ["alvo sem permissões",c=>c.usuario.permissoes=[]],
 ["alvo duplicado",c=>c.dados.usuarios.push({...c.usuario})],
 ["alvo não listado",c=>c.dados.usuarios=[]],
 ["contrato malformado",c=>c.dados.filiais=null],
 ["escopo vazio de gestor",c=>c.contexto.filiais=[]]
]) test(nome,()=>{
 const c={...caso(),habilitada:true}; mudar(c);
 assert.deepEqual(obterAutorizacoesEdicao(c.contexto,c.dados,c.habilitada),[]);
 assert.equal(autorizarEdicao(c.contexto,c.dados,c.entrada,c.habilitada),false);
});
test("novo escopo não pode exceder o autorizado",()=>{
 const c=caso();
 assert.equal(autorizarEdicao(c.contexto,c.dados,{...c.entrada,filiais:[X]},true),false);
 assert.equal(autorizarEdicao(c.contexto,c.dados,{...c.entrada,permissoes:[V,"Pendências:Visualizar"]},true),false);
 assert.equal(autorizarEdicao(c.contexto,c.dados,{...c.entrada,administrador:true},true),false);
});
