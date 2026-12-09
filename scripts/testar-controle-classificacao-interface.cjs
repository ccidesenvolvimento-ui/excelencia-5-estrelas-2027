"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const raiz = path.resolve(__dirname, "..");

const diretorio = path.join(
  raiz,
  "src/app/rh0034"
);

const fonte = fs.readFileSync(
  path.join(
    diretorio,
    "controle-classificacao-rh0034.ts"
  ),
  "utf8"
);

const compilado = ts.transpileModule(
  fonte,
  {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS
    }
  }
).outputText;

const modulo = { exports: {} };

vm.runInNewContext(
  compilado,
  {
    module: modulo,
    exports: modulo.exports
  }
);

const {
  adquirirBloqueioClassificacao: adquirir,
  liberarBloqueioClassificacao: liberar,
  consultarBloqueioClassificacao: consultar
} = modulo.exports;

let total = 0;

function teste(nome, executar) {

  executar();

  total++;

  console.log(
    `APROVADO [${total}]: ${nome}`
  );

}

let confirmacao;
let conciliacao;

teste("Estado inicial livre", () => {

  assert.equal(consultar(), null);

});

teste("Confirmacao adquire bloqueio", () => {

  confirmacao = adquirir("confirmacao");

  assert.ok(confirmacao);

  assert.equal(consultar(), "confirmacao");

});

teste("Segunda confirmacao bloqueada", () => {

  assert.equal(
    adquirir("confirmacao"),
    null
  );

});

teste("Conciliacao durante confirmacao bloqueada", () => {

  assert.equal(
    adquirir("conciliacao"),
    null
  );

});

teste("Bloqueio nao pode ser liberado por copia", () => {

  assert.equal(
    liberar({ ...confirmacao }),
    false
  );

  assert.equal(consultar(), "confirmacao");

});

teste("Confirmacao libera seu proprio bloqueio", () => {

  assert.equal(
    liberar(confirmacao),
    true
  );

  assert.equal(consultar(), null);

});

teste("Conciliacao adquire bloqueio", () => {

  conciliacao = adquirir("conciliacao");

  assert.ok(conciliacao);

  assert.equal(consultar(), "conciliacao");

});

teste("Confirmacao durante conciliacao bloqueada", () => {

  assert.equal(
    adquirir("confirmacao"),
    null
  );

});

teste("Segunda conciliacao bloqueada", () => {

  assert.equal(
    adquirir("conciliacao"),
    null
  );

});

teste("Bloqueio anterior nao libera operacao atual", () => {

  assert.equal(
    liberar(confirmacao),
    false
  );

  assert.equal(consultar(), "conciliacao");

});

teste("Conciliacao libera seu bloqueio", () => {

  assert.equal(
    liberar(conciliacao),
    true
  );

  assert.equal(consultar(), null);

});

teste("Acao desconhecida rejeitada", () => {

  assert.throws(
    () => adquirir("outra"),
    /Acao invalida/
  );

  assert.equal(consultar(), null);

});

const form = fs.readFileSync(
  path.join(
    diretorio,
    "ClassificacaoRh0034.tsx"
  ),
  "utf8"
);

const painel = fs.readFileSync(
  path.join(
    diretorio,
    "ConciliacaoClassificacaoRh0034.tsx"
  ),
  "utf8"
);

teste("Formulario adquire bloqueio antes do envio", () => {

  const inicio = form.indexOf(
    'adquirirBloqueioClassificacao("confirmacao")'
  );

  const envio = form.indexOf(
    '"/api/rh0034/classificar/confirmar"'
  );

  assert.ok(inicio >= 0);

  assert.ok(envio > inicio);

});

teste("Formulario libera bloqueio no finally", () => {

  assert.match(
    form,
    /finally\s*\{[^}]*liberarBloqueioClassificacao\(bloqueio\)/
  );

});

teste("Painel adquire bloqueio antes da consulta", () => {

  const inicio = painel.indexOf(
    'adquirirBloqueioClassificacao("conciliacao")'
  );

  const consulta = painel.indexOf(
    '"/api/rh0034/classificar/conciliar"'
  );

  assert.ok(inicio >= 0);

  assert.ok(consulta > inicio);

});

teste("Painel libera bloqueio no finally", () => {

  assert.match(
    painel,
    /finally\s*\{[^}]*liberarBloqueioClassificacao\(bloqueio\)/
  );

});

teste("Painel desabilita consulta concorrente", () => {

  assert.match(
    painel,
    /disabled=\{\s*!habilitada\s*\|\|\s*consultando\s*\|\|\s*operacaoEmAndamento\s*\}/
  );

});

teste("Recusa preserva referencia", () => {

  const trecho = form.split(
    'resultado.estado === "recusada"'
  )[1].split(
    'throw new Error("Resultado indeterminado.")'
  )[0];

  assert.match(trecho, /setIndeterminada\(true\)/);

  assert.doesNotMatch(
    trecho,
    /removerReferenciaClassificacao/
  );

});

teste("Ausencia na consulta preserva referencia", () => {

  const trecho = painel.split(
    'resultado.estado === "nao_localizada"'
  )[1].split(
    'resultado.estado !== "confirmada"'
  )[0];

  assert.doesNotMatch(
    trecho,
    /removerReferenciaClassificacao/
  );

});

assert.equal(total, 19);

console.log(
  `TOTAL DE TESTES DE CONTROLE: ${total}`
);

console.log(
  "SEM CONEXAO COM AUTH OU POSTGRESQL."
);
