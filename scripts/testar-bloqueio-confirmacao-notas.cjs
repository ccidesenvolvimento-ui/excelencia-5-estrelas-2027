"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");

const caminho =
  "src/app/api/importacoes/notas/confirmar/route.ts";

const codigo = fs.readFileSync(caminho, "utf8");

assert.match(
  codigo,
  /export async function POST\(\)/
);

assert.match(
  codigo,
  /return bloqueada\(\)/
);

assert.match(
  codigo,
  /status: 403/
);

assert.match(
  codigo,
  /gravacaoExecutada: false/
);

assert.match(
  codigo,
  /podeConfirmar: false/
);

assert.match(
  codigo,
  /Cache-Control": "no-store"/
);

assert.doesNotMatch(
  codigo,
  /\.rpc\s*\(/
);

assert.doesNotMatch(
  codigo,
  /confirmar_importacao_notas_pilares\s*\(/
);

assert.doesNotMatch(
  codigo,
  /service_role|SERVICE_ROLE_KEY/
);

assert.doesNotMatch(
  codigo,
  /process\.env/
);

assert.doesNotMatch(
  codigo,
  /createClient|criarClienteAutenticadoServidor/
);

console.log("APROVADO: rota retorna bloqueio 403.");
console.log("APROVADO: nenhuma flag libera confirmacao.");
console.log("APROVADO: nenhuma RPC invocada.");
console.log("APROVADO: nenhuma credencial utilizada.");
console.log("APROVADO: resposta declara gravacao falsa.");
console.log("BLOQUEIO DE CONFIRMACAO VALIDADO ESTATICAMENTE.");
