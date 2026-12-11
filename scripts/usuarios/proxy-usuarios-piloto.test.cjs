"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const raiz = path.resolve(__dirname, "../..");

const proxy = fs.readFileSync(
  path.join(raiz, "src/proxy.ts"),
  "utf8"
);

const endpoint = fs.readFileSync(
  path.join(
    raiz,
    "src/app/api/administracao/usuarios/route.ts"
  ),
  "utf8"
);

const regra = proxy.match(
  /const rotaUsuariosPermitida\s*=\s*([\s\S]*?);/
);

assert.ok(regra, "Regra administrativa ausente.");

const rota = "/api/administracao/usuarios";

function permite({
  caminho = rota,
  metodo = "GET",
  http = "true",
  pg = "true"
} = {}) {
  return vm.runInNewContext(regra[1], {
    caminho,
    metodo,
    process: {
      env: {
        EXCELENCIA_USUARIOS_HTTP_ENABLED: http,
        EXCELENCIA_USUARIOS_PG_ENABLED: pg
      }
    }
  });
}

test("GET administrativo encaminhado com flags ativas", () => {
  assert.equal(permite(), true);
});

test("POST administrativo encaminhado ao handler protegido", () => {
  assert.equal(permite({ metodo: "POST" }), true);
});

test("flag HTTP desabilitada bloqueia GET e POST", () => {
  for (const metodo of ["GET", "POST"]) {
    assert.equal(
      permite({ metodo, http: "false" }),
      false
    );
  }
});

test("flag PostgreSQL desabilitada bloqueia GET e POST", () => {
  for (const metodo of ["GET", "POST"]) {
    assert.equal(
      permite({ metodo, pg: "false" }),
      false
    );
  }
});

test("flags vazias nao habilitam a rota", () => {
  assert.equal(permite({ http: "", pg: "" }), false);
});

test("metodos nao auditados permanecem bloqueados", () => {
  for (const metodo of [
    "DELETE",
    "PATCH",
    "PUT",
    "HEAD",
    "OPTIONS"
  ]) {
    assert.equal(permite({ metodo }), false);
  }
});

test("regra nao autoriza outras rotas", () => {
  for (const caminho of [
    "/api/administracao",
    "/api/administracao/usuarios/",
    "/api/administracao/usuarios/editar",
    "/api/administracao/usuarios-extra",
    "/api/importacoes/notas/confirmar",
    "/api/desconhecida"
  ]) {
    assert.equal(permite({ caminho }), false);
  }
});

test("regra integra a lista restrita do proxy piloto", () => {
  const inicio = proxy.indexOf(
    "async function proxyPiloto("
  );

  const fim = proxy.indexOf(
    "export async function proxy("
  );

  assert.ok(inicio >= 0 && fim > inicio);

  const piloto = proxy.slice(inicio, fim);

  assert.match(
    piloto,
    /if\s*\(\s*rotaUsuariosPermitida\s*\|\|/
  );

  assert.ok(
    piloto.indexOf("if (!ambienteHttpAuthPilotoValido())") <
    piloto.indexOf("const rotaUsuariosPermitida")
  );

  assert.match(
    piloto,
    /if\s*\(rotaApi\)\s*\{[\s\S]*?403/
  );
});

test("handler preserva verificacao de administrador e escopo", () => {
  assert.match(
    endpoint,
    /contexto\.administrador !== true/
  );

  assert.match(
    endpoint,
    /contexto\.filiais\.length === 0/
  );

  assert.match(
    endpoint,
    /"Configurações:Visualizar"/
  );

  assert.match(
    endpoint,
    /"Configurações:Editar"/
  );

  assert.match(
    endpoint,
    /await contextoAdmin\(request\)/
  );
});

test("POST preserva origem, autorizacao e bloqueio de criacao", () => {
  const post = endpoint.slice(
    endpoint.indexOf("export async function POST")
  );

  assert.match(
    post,
    /!habilitado\(\) \|\| !origemPilotoValida\(request\)/
  );

  assert.match(
    post,
    /await contextoAdmin\(request, true\)/
  );

  assert.match(
    post,
    /if \(!criacaoHabilitada\(\)\)/
  );

  assert.match(
    endpoint,
    /EXCELENCIA_USUARIOS_CRIACAO_ENABLED === "true"/
  );

  assert.match(
    endpoint,
    /EXCELENCIA_USUARIOS_AUTH_ENABLED === "true"/
  );

  assert.match(
    endpoint,
    /Boolean\(process\.env\.EXCELENCIA_USUARIOS_AUTH_TOKEN\)/
  );
});
