"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {stripTypeScriptTypes} = require("node:module");
function transpilar(codigo, nome) {
  // Executa exatamente a função HTTP, sem dependências Next/DB e sem rede.
  return stripTypeScriptTypes(codigo.replace("export async function "+nome,"async function "+nome))+
    "\nexports."+nome+" = "+nome+";";
}

const GESTOR =
  "93000000-0000-4000-8000-000000000001";

const USUARIO =
  "93000000-0000-4000-8000-000000000002";

const FILIAL =
  "92000000-0000-4000-8000-000000000001";

function entrada() {
  return {
    usuarioId: USUARIO,
    nome: "Usuario editado",
    filiais: [FILIAL],
    permissoes: ["Visão geral:Visualizar"],
    estadoEsperado: {
      nome: "Usuario editavel",
      administrador: false,
      ativo: true,
      filiais: [FILIAL],
      permissoes: ["Visão geral:Visualizar"]
    }
  };
}

function montar(opcoes = {}) {

  const arquivo = path.resolve(
    __dirname,
    "../../src/app/api/administracao/usuarios/route.ts"
  );

  const codigo = fs.readFileSync(arquivo, "utf8");

  const inicio = codigo.indexOf(
    "export async function PATCH("
  );

  assert.ok(inicio >= 0);

  const js = transpilar(codigo.slice(inicio), "PATCH");

  const modulo = { exports: {} };

  const chamadas = {
    sessoes: 0,
    edicoes: 0,
    consultas: 0
  };

  const contexto = {
    usuarioId: GESTOR,
    administrador: true,
    filiais: [FILIAL],
    permissoes: ["Configurações:Visualizar","Configurações:Editar","Visão geral:Visualizar"]
  };

  vm.runInNewContext(js, {

    exports: modulo.exports,
    module: modulo,
    Buffer,

    habilitado:
      () => opcoes.habilitado !== false,

    origemPilotoValida:
      () => opcoes.origem !== false,

    edicaoHabilitada:
      () => opcoes.edicao !== false,

    async contextoAdmin(request, editar) {

      assert.equal(editar, true);

      chamadas.sessoes++;

      if (opcoes.semSessao) return null;

      if (
        (opcoes.revogado && chamadas.sessoes > 1) ||
        (opcoes.revogadoFinal && chamadas.sessoes > 2)
      ) return null;

      if (
        opcoes.identidadeAlterada &&
        chamadas.sessoes > 1
      ) return { usuarioId: USUARIO };

      return contexto;

    },

    respostaAuthPiloto(dados, status = 200) {
      return { dados, status };
    },

    require(nome) {

      if (
        nome.endsWith("/validar-edicao-usuario.cjs")
      ) {
        return require("./validar-edicao-usuario.cjs");
      }

      if (nome.endsWith("/autorizacao-edicao-usuario.cjs")) {
        return require("./autorizacao-edicao-usuario.cjs");
      }

      if (
        nome.endsWith("/gateway-usuarios-piloto.cjs")
      ) {

        return {

          async consultarUsuarios(c) {
            chamadas.consultas++;
            assert.equal(c.usuarioId,GESTOR);
            return {
              edicaoDisponivel: opcoes.semExecute !== true,
              usuarios: opcoes.alvoAusente ? [] : [{id:USUARIO,...entrada().estadoEsperado,...opcoes.alvo}],
              filiais: opcoes.filialInativa ? [] : [{id:FILIAL}]
            };
          },
          async editarUsuario(c,d,revalidar) {

            chamadas.edicoes++;

            assert.equal(c.usuarioId, GESTOR);
            assert.equal(d.usuarioId, USUARIO);

            if (opcoes.codigo) {
              throw Object.assign(
                new Error("Falha simulada"),
                { code: opcoes.codigo }
              );
            }

            if (!(await revalidar())) throw Object.assign(new Error("Revogado"),{code:"PG_NAO_AUTORIZADO"});

            return {
              usuarioId: d.usuarioId,
              alterado: true,
              estado: {
                ...d.estadoEsperado,
                nome: d.nome
              }
            };

          }

        };

      }

      throw new Error(
        "Dependencia inesperada: " + nome
      );

    }

  });

  return {
    patch: modulo.exports.PATCH,
    chamadas
  };

}

function requisicao(dados = entrada(),
  tipo = "application/json") {

  return new Request(
    "https://excelencia.decamservice.com/api/administracao/usuarios",
    {
      method: "PATCH",
      headers: { "Content-Type": tipo },
      body: JSON.stringify(dados)
    }
  );

}

test("PATCH autorizado retorna 200", async () => {

  const m = montar();

  const r = await m.patch(requisicao());

  assert.equal(r.status, 200);
  assert.equal(r.dados.alterado, true);
  assert.equal(m.chamadas.sessoes, 3);
  assert.equal(m.chamadas.edicoes, 1);

});

for (const [nome, opcoes, status] of [

  ["Ambiente desabilitado", { habilitado: false }, 403],
  ["Origem invalida", { origem: false }, 403],
  ["Sessao ausente", { semSessao: true }, 403],
  ["Edicao desabilitada", { edicao: false }, 503],
  ["Sessao revogada", { revogado: true }, 403],
  [
    "Identidade alterada durante requisicao",
    { identidadeAlterada: true },
    403
  ]

]) {

  test(nome, async () => {

    const m = montar(opcoes);

    const r = await m.patch(requisicao());

    assert.equal(r.status, status);
    assert.equal(m.chamadas.edicoes, 0);

  });

}

test("Content-Type invalido bloqueado", async () => {

  const m = montar();

  const r = await m.patch(
    requisicao(entrada(), "text/plain")
  );

  assert.equal(r.status, 400);
  assert.equal(m.chamadas.edicoes, 0);

});

test("JSON malformado bloqueado", async () => {

  const m = montar();

  const r = await m.patch(new Request(
    "https://excelencia.decamservice.com",
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: "{invalido"
    }
  ));

  assert.equal(r.status, 400);
  assert.equal(m.chamadas.edicoes, 0);

});

test("Corpo acima de 32 KiB bloqueado", async () => {

  const m = montar();

  const r = await m.patch(
    requisicao({
      ...entrada(),
      nome: "A".repeat(40000)
    })
  );

  assert.equal(r.status, 413);
  assert.equal(m.chamadas.edicoes, 0);

});

test("Autoedicao bloqueada antes do gateway", async () => {

  const m = montar();

  const r = await m.patch(
    requisicao({
      ...entrada(),
      usuarioId: GESTOR
    })
  );

  assert.equal(r.status, 403);
  assert.equal(m.chamadas.edicoes, 0);

});

test("Entrada com campo indevido bloqueada", async () => {

  const m = montar();

  const r = await m.patch(
    requisicao({
      ...entrada(),
      administrador: true
    })
  );

  assert.equal(r.status, 400);
  assert.equal(m.chamadas.edicoes, 0);

});

for (const [codigo, status] of [

  ["PG_EDICAO_CONFLITO", 409],
  ["PG_NAO_AUTORIZADO", 403],
  ["ADMINISTRACAO_NAO_AUTORIZADA", 403],
  ["PG_CADASTRO_INVALIDO", 400],
  ["PG_RESULTADO_INCERTO", 503],
  ["PG_OPERACAO_INDISPONIVEL", 503]

]) {

  test("Resposta HTTP para " + codigo, async () => {

    const m = montar({ codigo });

    const r = await m.patch(requisicao());

    assert.equal(r.status, status);
    assert.equal(m.chamadas.edicoes, 1);

  });

}

for (const [nome,opcoes] of [
  ["função sem EXECUTE",{semExecute:true}],
  ["alvo ausente",{alvoAusente:true}],
  ["alvo inativo",{alvo:{ativo:false}}],
  ["alvo administrador",{alvo:{administrador:true}}],
  ["filial inativa",{filialInativa:true}],
  ["privilégio atual além do gestor",{alvo:{permissoes:["Configurações:Editar"]}}]
]) test("PATCH bloqueia "+nome,async()=>{
 const m=montar(opcoes),r=await m.patch(requisicao());
 assert.equal(r.status,403);
 assert.equal(m.chamadas.consultas,1);
 assert.equal(m.chamadas.edicoes,0);
});
test("PATCH impede novos escopos mesmo com sessão válida",async()=>{
 for(const d of [
  {...entrada(),filiais:["92000000-0000-4000-8000-000000000002"]},
  {...entrada(),permissoes:["Pendências:Visualizar"]}
 ]){
  const m=montar(),r=await m.patch(requisicao(d));
  assert.equal(r.status,403);assert.equal(m.chamadas.edicoes,0);
 }
});
test("GET fornece somente capacidades individuais calculadas",async()=>{
 const arquivo=path.resolve(__dirname,"../../src/app/api/administracao/usuarios/route.ts");
 const codigo=fs.readFileSync(arquivo,"utf8");
 const js=transpilar(codigo.slice(codigo.indexOf("export async function GET("),codigo.indexOf("export async function POST(")),"GET");
 const modulo={exports:{}};
 for(const ativo of [true,false]){
  vm.runInNewContext(js,{
   exports:modulo.exports,
   habilitado:()=>true,edicaoHabilitada:()=>true,criacaoHabilitada:()=>false,
   contextoAdmin:async()=>({usuarioId:GESTOR,administrador:true,filiais:[FILIAL],permissoes:["Configurações:Visualizar","Configurações:Editar","Visão geral:Visualizar"]}),
   PERMISSOES:["Visão geral:Visualizar"],
   respostaAuthPiloto:(dados,status=200)=>({dados,status}),
   require(nome){
    if(nome.endsWith("/autorizacao-edicao-usuario.cjs"))return require("./autorizacao-edicao-usuario.cjs");
    if(nome.endsWith("/gateway-usuarios-piloto.cjs"))return {consultarUsuarios:async()=>({edicaoDisponivel:ativo,usuarios:[{id:USUARIO,...entrada().estadoEsperado},{id:GESTOR,...entrada().estadoEsperado,administrador:true}],filiais:[{id:FILIAL}]})};
    throw Error(nome);
   }
  });
  const r=await modulo.exports.GET(new Request("https://teste.example.invalid"));
  assert.equal(r.status,200);
  assert.equal(r.dados.podeEditar,ativo);
  assert.equal(r.dados.autorizacoesEdicao.length,ativo?1:0);
  if(ativo)assert.equal(r.dados.autorizacoesEdicao[0].usuarioId,USUARIO);
 }
});

test("Revogação Auth após escrita SQL simulada impede sucesso", async () => {
  const m=montar({revogadoFinal:true});
  const r=await m.patch(requisicao());
  assert.equal(r.status,403);
  assert.equal(m.chamadas.sessoes,3);
  assert.equal(m.chamadas.edicoes,1);
});
