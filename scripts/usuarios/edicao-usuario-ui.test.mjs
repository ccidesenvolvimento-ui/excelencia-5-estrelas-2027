import test from "node:test";
import assert from "node:assert/strict";
import {criarRascunho,montarEdicao,podePrepararEdicao} from "../../src/app/configuracoes/edicao-usuario-ui.mjs";
import contrato from "./validar-edicao-usuario.cjs";
const f="92000000-0000-4000-8000-000000000001", f2="92000000-0000-4000-8000-000000000002";
const id="93000000-0000-4000-8000-000000000002";
const p="Visão geral:Visualizar", p2="Pendências:Visualizar";
const u={id,nome:"Usuário Fictício",administrador:false,ativo:true,filiais:[f],permissoes:[p]};
const a={usuarioId:id,filiais:[f,f2],permissoes:[p,p2]};
const draft=()=>criarRascunho(u);
test("autorização individual ausente bloqueia",()=>assert.equal(montarEdicao(u,draft(),null),null));
test("autorização de outro usuário bloqueia",()=>assert.equal(montarEdicao(u,draft(),{...a,usuarioId:"outro"}),null));
test("administrador não editável",()=>assert.equal(podePrepararEdicao({...u,administrador:true},a),false));
test("inativo não editável",()=>assert.equal(podePrepararEdicao({...u,ativo:false},a),false));
test("escopo anterior incompleto bloqueia",()=>assert.equal(podePrepararEdicao(u,{...a,filiais:[f2]}),false));
test("filial não delegável bloqueia",()=>assert.equal(montarEdicao(u,{...draft(),filiais:["outra"]},a),null));
test("permissão não delegável bloqueia",()=>assert.equal(montarEdicao(u,{...draft(),permissoes:["Configurações:Editar"]},a),null));
test("nome inválido bloqueia",()=>assert.equal(montarEdicao(u,{...draft(),nome:"A"},a),null));
test("sem filiais bloqueia",()=>assert.equal(montarEdicao(u,{...draft(),filiais:[]},a),null));
test("sem permissão de visualização bloqueia",()=>assert.equal(montarEdicao(u,{...draft(),permissoes:["importar:acidentes"]},{...a,permissoes:[p,"importar:acidentes"]}),null));
test("permissão de exportar sem visualizar bloqueia",()=>assert.equal(montarEdicao(u,{...draft(),permissoes:[p,"Pendências:Exportar"]},{...a,permissoes:[p,"Pendências:Exportar"]}),null));
test("rascunho não modifica o estado original",()=>{const d=draft();d.filiais.push(f2);d.permissoes.push(p2);assert.deepEqual(u.filiais,[f]);assert.deepEqual(u.permissoes,[p]);});
test("payload mantém estado esperado e é aceito pelo contrato existente",()=>{const d={nome:"Nome Fictício Editado",filiais:[f2],permissoes:[p2]};const payload=montarEdicao(u,d,a);assert.deepEqual(payload,{usuarioId:id,...d,estadoEsperado:{nome:u.nome,administrador:false,ativo:true,filiais:[f],permissoes:[p]}});assert.ok(contrato.validarEdicao(payload));});

import {selecionarAutorizacao,enviarEdicaoUsuario} from "../../src/app/configuracoes/edicao-usuario-ui.mjs";
test("ausência ou indicador genérico não autoriza edição",()=>{
 for(const v of [undefined,true,{podeEditar:true},[],[{...a,usuarioId:"outro"}],[a,a],[{...a,filiais:null}]]){
  assert.equal(selecionarAutorizacao(u,v),null);
 }
 assert.deepEqual(selecionarAutorizacao(u,[a]),a);
});
const payload=montarEdicao(u,{...draft(),nome:"Nome editado"},a);
test("adaptador PATCH usa mesmo domínio e retorno consistente",async()=>{
 const r=await enviarEdicaoUsuario(payload,async(url,op)=>{
  assert.equal(url,"/api/administracao/usuarios");
  assert.equal(op.method,"PATCH");assert.equal(op.credentials,"same-origin");
  assert.deepEqual(JSON.parse(op.body),payload);
  return new Response(JSON.stringify({usuarioId:id,alterado:true,estado:{...payload.estadoEsperado,nome:payload.nome}}),{status:200});
 });
 assert.equal(r,"confirmado");
});
for(const [status,esperado] of [[409,"conflito"],[403,"recusado"],[400,"recusado"],[503,"incerto"]]){
 test("adaptador trata HTTP "+status,async()=>assert.equal(await enviarEdicaoUsuario(payload,async()=>new Response("{}",{status})),esperado));
}
test("retorno divergente ou falha de rede não confirma edição",async()=>{
 assert.equal(await enviarEdicaoUsuario(payload,async()=>new Response(JSON.stringify({usuarioId:"outro",alterado:true,estado:payload.estadoEsperado}),{status:200})),"incerto");
 assert.equal(await enviarEdicaoUsuario(payload,async()=>{throw Error("offline")}),"incerto");
});
