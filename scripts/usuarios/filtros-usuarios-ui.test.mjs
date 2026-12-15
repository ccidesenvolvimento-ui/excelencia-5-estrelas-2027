import test from "node:test";
import assert from "node:assert/strict";
import {filtrarUsuarios} from "../../src/app/configuracoes/filtros-usuarios.mjs";

const usuarios=Object.freeze([
  Object.freeze({id:"1",nome:"João Exemplo",ativo:true,administrador:false,filiais:Object.freeze(["f1"])}),
  Object.freeze({id:"2",nome:"Maria Fictícia",ativo:false,administrador:false,filiais:Object.freeze(["f2"])}),
  Object.freeze({id:"3",nome:"Admin Teste",ativo:true,administrador:true,filiais:Object.freeze(["f1","f2"])})
]);
const padrao={busca:"",situacao:"todos",perfil:"todos",filial:""};
const ids=(f={})=>filtrarUsuarios(usuarios,{...padrao,...f}).map(u=>u.id);
test("sem filtros preserva lista e ordem",()=>assert.deepEqual(ids(),["1","2","3"]));
test("busca ignora caixa, acentos e espaços externos",()=>assert.deepEqual(ids({busca:"  JOAO "}),["1"]));
test("busca parcial",()=>assert.deepEqual(ids({busca:"ficticia"}),["2"]));
test("somente ativos",()=>assert.deepEqual(ids({situacao:"ativo"}),["1","3"]));
test("somente inativos",()=>assert.deepEqual(ids({situacao:"inativo"}),["2"]));
test("perfil administrador",()=>assert.deepEqual(ids({perfil:"administrador"}),["3"]));
test("perfil usuario comum",()=>assert.deepEqual(ids({perfil:"usuario"}),["1","2"]));
test("filial inclui conta com varias filiais",()=>assert.deepEqual(ids({filial:"f2"}),["2","3"]));
test("filtros combinados",()=>assert.deepEqual(ids({busca:"teste",situacao:"ativo",perfil:"administrador",filial:"f2"}),["3"]));
test("nenhum resultado",()=>assert.deepEqual(ids({situacao:"inativo",filial:"f1"}),[]));
test("filtro desconhecido não amplia a lista",()=>assert.deepEqual(ids({situacao:"excluido"}),[]));
test("lista vazia",()=>assert.deepEqual(filtrarUsuarios([],padrao),[]));
test("filtrar não modifica dados originais",()=>{ids({busca:"joao"});assert.deepEqual(usuarios.map(u=>u.id),["1","2","3"]);});
