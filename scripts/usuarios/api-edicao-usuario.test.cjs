"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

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

  const js = ts.transpileModule(
    codigo.slice(inicio),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS
      }
    }
  ).outputText;

  const modulo = { exports: {} };

  const chamadas = {
    sessoes: 0,
    edicoes: 0
  };

  const contexto = {
    usuarioId: GESTOR,
    administrador: true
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
        opcoes.revogado &&
        chamadas.sessoes > 1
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

      if (
        nome.endsWith("/gateway-usuarios-piloto.cjs")
      ) {

        return {

          async editarUsuario(c,d) {

            chamadas.edicoes++;

            assert.equal(c.usuarioId, GESTOR);
            assert.equal(d.usuarioId, USUARIO);

            if (opcoes.codigo) {
              throw Object.assign(
                new Error("Falha simulada"),
                { code: opcoes.codigo }
              );
            }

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
  assert.equal(m.chamadas.sessoes, 2);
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
