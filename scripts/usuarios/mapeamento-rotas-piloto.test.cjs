
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const ts = require(
  path.join(process.cwd(), "node_modules/typescript")
);

const codigo = fs.readFileSync(
  "src/lib/permissoes-rotas.ts",
  "utf8"
);

const compilado = ts.transpileModule(codigo, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022
  }
}).outputText;

const contexto = {
  exports: {}
};

vm.runInNewContext(compilado, contexto);

const permissao =
  contexto.exports.permissaoParaRota;

assert.equal(typeof permissao, "function");

const esperadas = {

  "/visao-geral": "Visão geral:Visualizar",
  "/ranking": "Ranking e relatórios:Visualizar",
  "/pendencias": "Pendências:Visualizar",
  "/importacoes": "Importações:Visualizar",
  "/rh0034": "RH0034:Visualizar",
  "/ajustes-notas": "Ranking e relatórios:Editar",
  "/configuracoes": "Configurações:Visualizar",
  "/painel": "Visão geral:Visualizar",
  "/relatorios": "Ranking e relatórios:Visualizar",
  "/usuarios": "Configurações:Visualizar"

};

let total = 0;

for (const [rota, esperado] of Object.entries(esperadas)) {

  assert.equal(permissao(rota), esperado);
  assert.equal(permissao(rota + "/"), esperado);

  total += 2;

  console.log("APROVADO:", rota, esperado);

}

for (const rota of [
  "/rota-desconhecida",
  "/motorista",
  "/motorista/",
  "/motorista/sw.js",
  "/motorista/manifest.webmanifest",
  "/diagnostico",
  "/diagnostico/",
  "/diagnostico/testes",
  "/motoristas",
  "/ajustes-notas-invalido",
  "/api/ajustes-notas",
  "/api/administracao/usuarios"
]) {

  assert.equal(permissao(rota), null);

  total++;

  console.log("NEGACAO PADRAO:", rota);

}

console.log("Total aprovado:", total);
