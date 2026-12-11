"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const codigo = fs.readFileSync(
  path.resolve(
    __dirname,
    "../../src/components/FormularioLoginSupabase.tsx"
  ),
  "utf8"
);

const inicio = codigo.indexOf("  const destinos = [");

const fim = codigo.indexOf(
  "  const destino = destinos.find(",
  inicio
);

assert.ok(inicio >= 0 && fim > inicio);

const trecho = codigo.slice(inicio, fim);

const regra = codigo.match(
  /useEffect\(\(\) => \{\s*if \(\s*!piloto \|\|[\s\S]*?window\.location\.replace\(rotaAutorizada\);/
);

assert.ok(regra);

const corpo = regra[0].slice(
  regra[0].indexOf("{") + 1
);

function destino(permissoes, rh = true) {
  return vm.runInNewContext(
    trecho + `
      destinos.find(
        ([permissao]) =>
          permissoes.includes(permissao)
      )?.[1]
    `,
    {
      permissoes,
      process: {
        env: {
          NEXT_PUBLIC_EXCELENCIA_RH0034_PILOTO_ENABLED:
            String(rh)
        }
      }
    }
  );
}

function redirecionar(alteracoes = {}) {
  const chamadas = [];

  vm.runInNewContext(
    "(function(){" + corpo + "})()",
    {
      piloto: true,
      verificando: false,
      ocupado: false,
      usuario: "Usuario de teste",
      rotaAutorizada: "/visao-geral",
      window: {
        location: {
          replace: rota => chamadas.push(rota)
        }
      },
      ...alteracoes
    }
  );

  return chamadas;
}

test("Visao geral prioritaria para administrador", () => {
  assert.equal(destino([
    "Visão geral:Visualizar",
    "Ranking e relatórios:Visualizar",
    "Importações:Visualizar",
    "RH0034:Visualizar"
  ]), "/visao-geral");
});

test("Usuario comum direcionado a Visao geral", () => {
  assert.equal(destino([
    "Visão geral:Visualizar",
    "Ranking e relatórios:Visualizar"
  ]), "/visao-geral");
});

test("Usuario somente Ranking", () => {
  assert.equal(destino([
    "Ranking e relatórios:Visualizar"
  ]), "/ranking");
});

test("Usuario somente Importacoes", () => {
  assert.equal(destino([
    "Importações:Visualizar"
  ]), "/importacoes");
});

test("Usuario somente RH0034", () => {
  assert.equal(destino([
    "RH0034:Visualizar"
  ]), "/rh0034");
});

test("RH0034 desabilitado nao selecionado", () => {
  assert.equal(destino([
    "RH0034:Visualizar"
  ], false), undefined);
});

test("Sem permissao nao recebe destino", () => {
  assert.equal(destino([]), undefined);
});

test("Permissao desconhecida nao autoriza destino", () => {
  assert.equal(
    destino(["permissao:desconhecida"]),
    undefined
  );
});

test("Sessao confirmada redireciona automaticamente", () => {
  assert.deepEqual(
    redirecionar(),
    ["/visao-geral"]
  );
});

test("Usuario nao autenticado permanece no login", () => {
  assert.deepEqual(
    redirecionar({ usuario: null }),
    []
  );
});

test("Sessao em verificacao nao redireciona", () => {
  assert.deepEqual(
    redirecionar({ verificando: true }),
    []
  );
});

test("Autenticacao em andamento nao redireciona", () => {
  assert.deepEqual(
    redirecionar({ ocupado: true }),
    []
  );
});

test("Sem destino autorizado nao redireciona", () => {
  assert.deepEqual(
    redirecionar({ rotaAutorizada: undefined }),
    []
  );
});

test("Ambiente demonstrativo permanece inalterado", () => {
  assert.deepEqual(
    redirecionar({ piloto: false }),
    []
  );
});
