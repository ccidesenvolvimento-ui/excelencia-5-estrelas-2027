"use strict";

const assert = require("node:assert/strict");

const {
  prepararConfirmacaoNotas: preparar,
} = require(
  "./importacoes/preparar-confirmacao-notas.cjs"
);

const pessoa =
  "74000000-0000-4000-8000-000000000021";
const filial =
  "74000000-0000-4000-8000-000000000011";
const outraPessoa =
  "74000000-0000-4000-8000-000000000022";

const hash = "a".repeat(64);

const registro = {
  linha: 3,
  colaboradorId: pessoa,
  filialId: filial,
  competencia: "2027-01-01",
  segmento: "Florestal",
  nota: 85,
  fonteDirigibilidade: null,
};

function executar(tipo = "produtividade", lista = [registro]) {
  return preparar(tipo, lista, "Produtividade.xlsx", hash);
}

const resultado = executar();

assert.equal(resultado.quantidade, 1);
assert.equal(resultado.tipo, "produtividade");
assert.equal(
  resultado.prontoParaRevalidacaoTransacional,
  true
);
assert.equal(resultado.coberturaGlobalVerificada, false);
assert.equal(resultado.gravacaoExecutada, false);

for (const tipo of [
  "produtividade",
  "jornada",
  "treinamentos",
]) {
  assert.equal(executar(tipo).quantidade, 1);
}

const dirigibilidade = executar(
  "dirigibilidade",
  [{
    ...registro,
    fonteDirigibilidade: "gobrax",
  }]
);

assert.equal(dirigibilidade.quantidade, 1);

assert.throws(
  () => executar("seguranca"),
  /Pilar/
);

assert.throws(
  () => executar("produtividade", []),
  /Quantidade/
);

assert.throws(
  () => executar("produtividade", [registro, registro]),
  /Linha invalida/
);

assert.throws(
  () => executar("produtividade", [
    registro,
    {
      ...registro,
      linha: 4,
    },
  ]),
  /duplicada/
);

assert.throws(
  () => executar("produtividade", [{
    ...registro,
    competencia: "2026-12-01",
  }]),
  /Competencia/
);

assert.throws(
  () => executar("produtividade", [{
    ...registro,
    nota: 101,
  }]),
  /Nota/
);

assert.throws(
  () => executar("produtividade", [{
    ...registro,
    nota: 85.123,
  }]),
  /Nota/
);

assert.throws(
  () => executar("produtividade", [{
    ...registro,
    colaboradorId: "ID-FICTICIO",
  }]),
  /Identificadores/
);

assert.throws(
  () => executar("dirigibilidade", [registro]),
  /Fonte/
);

assert.throws(
  () => executar("produtividade", [{
    ...registro,
    fonteDirigibilidade: "idt",
  }]),
  /Fonte/
);

assert.throws(
  () => preparar(
    "produtividade",
    [registro],
    "arquivo.xlsx",
    "hash-invalido"
  ),
  /Hash/
);

// Regressao: 0.29 * 100 nao e exato em IEEE 754.
for (const nota of [0.01, 0.29, 1.01, 99.99, 100]) {
  assert.equal(
    executar("produtividade", [{ ...registro, nota }])
      .quantidade,
    1
  );
}

for (const nota of [0.001, 1.234, -0.01, 100.01]) {
  assert.throws(
    () => executar(
      "produtividade",
      [{ ...registro, nota }]
    ),
    /Nota/
  );
}

console.log("APROVADO: precisao decimal sem falso bloqueio.");

const segundo = {
  ...registro,
  linha: 4,
  colaboradorId: outraPessoa,
  nota: 90,
};

assert.equal(
  executar("produtividade", [registro, segundo])
    .quantidade,
  2
);

console.log("APROVADO: quatro pilares permitidos.");
console.log("APROVADO: seguranca excluida deste fluxo.");
console.log("APROVADO: duplicidade de nota bloqueada.");
console.log("APROVADO: competencia restrita a 2027.");
console.log("APROVADO: nota entre 0 e 100.");
console.log("APROVADO: duas casas decimais.");
console.log("APROVADO: UUIDs obrigatorios.");
console.log("APROVADO: fonte de dirigibilidade validada.");
console.log("APROVADO: hash de arquivo obrigatorio.");
console.log("APROVADO: lote com dois registros.");
console.log("NENHUMA CONFIRMACAO OU GRAVACAO EXECUTADA.");
