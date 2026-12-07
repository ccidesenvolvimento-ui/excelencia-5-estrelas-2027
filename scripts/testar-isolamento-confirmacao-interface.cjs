"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const arquivo = path.resolve(
  __dirname,
  "../src/lib/isolamento-confirmacao-interface.ts"
);

const compilado = ts.transpileModule(
  fs.readFileSync(arquivo, "utf8"),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }
).outputText;

const modulo = { exports: {} };

new Function(
  "module",
  "exports",
  compilado
)(modulo, modulo.exports);

const {
  chavePendenciaPorUsuario,
  interpretarEscopoSessao,
  comTravaConfirmacao,
  TRAVA_CONFIRMACAO_PILOTO,
} = modulo.exports;

let total = 0;

function aprovado(mensagem) {
  total++;
  console.log("APROVADO:", mensagem);
}

async function principal() {

  const a = "a".repeat(64);
  const b = "b".repeat(64);

  const chaveA = chavePendenciaPorUsuario(a);
  const chaveB = chavePendenciaPorUsuario(b);

  assert.notEqual(chaveA, chaveB);

  aprovado("Usuarios com chaves distintas.");

  assert.equal(
    chavePendenciaPorUsuario(a),
    chaveA
  );

  aprovado("Chave estavel por usuario.");

  for (const invalido of [
    null,
    undefined,
    "",
    "abc",
    "../pendencia",
    "z".repeat(64),
    {},
  ]) {

    assert.throws(() =>
      chavePendenciaPorUsuario(invalido)
    );
  }

  aprovado("Escopos invalidos bloqueados.");

  const sessao = {
    autenticado: true,
    escopoArmazenamento: a,
    permissoes: ["Importações:Visualizar"],
    filiais: ["filial-ficticia"],
  };

  assert.equal(
    interpretarEscopoSessao(sessao),
    chaveA
  );

  aprovado("Sessao autorizada.");

  for (const invalida of [
    null,
    [],
    { ...sessao, autenticado: false },
    { ...sessao, permissoes: [] },
    { ...sessao, filiais: [] },
    { ...sessao, escopoArmazenamento: "" },
  ]) {

    assert.throws(() =>
      interpretarEscopoSessao(invalida)
    );
  }

  aprovado("Sessoes invalidas bloqueadas.");

  const original =
    Object.getOwnPropertyDescriptor(
      globalThis,
      "navigator"
    );

  try {

    Object.defineProperty(
      globalThis,
      "navigator",
      {
        configurable: true,
        value: {},
      }
    );

    let executado = false;

    await assert.rejects(
      comTravaConfirmacao(async () => {
        executado = true;
      })
    );

    assert.equal(executado, false);

    aprovado("Ausencia de trava bloqueia operacao.");

    let ocupada = false;

    Object.defineProperty(
      globalThis,
      "navigator",
      {
        configurable: true,
        value: {
          locks: {
            async request(nome, opcoes, callback) {

              assert.equal(
                nome,
                TRAVA_CONFIRMACAO_PILOTO
              );

              assert.equal(
                opcoes.mode,
                "exclusive"
              );

              assert.equal(
                opcoes.ifAvailable,
                true
              );

              if (ocupada) {
                return callback(null);
              }

              ocupada = true;

              try {

                return await callback({ name: nome });

              } finally {

                ocupada = false;
              }
            },
          },
        },
      }
    );

    let liberar;

    const espera = new Promise(resolve => {
      liberar = resolve;
    });

    const primeira =
      comTravaConfirmacao(async () => {
        await espera;
        return "concluida";
      });

    let segundaExecutada = false;

    try {

      await assert.rejects(
        comTravaConfirmacao(async () => {
          segundaExecutada = true;
        }),
        /outra aba/
      );

      assert.equal(segundaExecutada, false);

      aprovado("Operacao concorrente bloqueada.");

    } finally {

      liberar();
    }

    assert.equal(
      await primeira,
      "concluida"
    );

    assert.equal(
      await comTravaConfirmacao(async () => 97),
      97
    );

    aprovado("Trava liberada apos sucesso.");

    await assert.rejects(
      comTravaConfirmacao(async () => {
        throw new Error("Falha simulada.");
      }),
      /Falha simulada/
    );

    assert.equal(
      await comTravaConfirmacao(async () => true),
      true
    );

    aprovado("Trava liberada apos falha.");

  } finally {

    if (original) {

      Object.defineProperty(
        globalThis,
        "navigator",
        original
      );

    } else {

      delete globalThis.navigator;
    }
  }

  assert.equal(total, 9);

  console.log(
    "TOTAL DE TESTES DE ISOLAMENTO APROVADOS:",
    total
  );

  console.log("SEM CONEXAO OU GRAVACAO NO BANCO.");
}

principal().catch(erro => {
  console.error(erro);
  process.exitCode = 1;
});
