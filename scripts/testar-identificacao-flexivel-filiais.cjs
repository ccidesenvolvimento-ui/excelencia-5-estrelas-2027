"use strict";

const assert = require("node:assert/strict");

const {
  conciliarNotas,
} = require("./importacoes/conciliar-notas.cjs");

const bracell = {
  id: "filial-a",
  empresa_id: "empresa-a",
  codigo: "01",
  nome: "Bracell",
};

const outra = {
  id: "filial-b",
  empresa_id: "empresa-b",
  codigo: "02",
  nome: "Outra filial",
};

const pessoa = {
  id: "motorista-a",
  empresa_id: "empresa-a",
  filial_id: "filial-a",
  matricula: "003",
  nome: "PESSOA FICTICIA 3",
  participa_programa: true,
  categoria_id: 1,
};

const categorias = [
  { id: 1, nome: "Florestal" },
];

function conciliar(
  filial,
  filiais = [bracell, outra],
  extras = {}
) {
  return conciliarNotas(
    [{
      linha: 3,
      filial,
      matricula: "003",
      nome: "PESSOA FICTICIA 3",
      segmento: "Florestal",
      competencia: "2027-01-01",
      nota: 88,
      ...extras,
    }],
    filiais,
    [pessoa],
    categorias,
    filiais.map(f => f.id)
  );
}

for (const entrada of [
  "01",
  "1",
  "001",
  "Bracell",
  "BRACELL",
  "bracell",
  "  Bracell  ",
  "01-Bracell",
  "01 - Bracell",
  "1-Bracell",
  "001 - BRACELL",
  "01 – Bracell",
  "01 — Bracell",
]) {
  const resultado = conciliar(entrada);

  assert.equal(
    resultado.conciliados,
    1,
    entrada
  );

  assert.equal(resultado.bloqueados, 0);

  assert.equal(
    resultado.registros[0].filialId,
    "filial-a"
  );

  assert.equal(
    resultado.registros[0].colaboradorId,
    "motorista-a"
  );

  assert.equal(resultado.podeGravar, false);
  assert.equal(resultado.gravacaoExecutada, false);

  console.log("APROVADO:", entrada);
}

// Identificacoes divergentes ou inexistentes.

for (const entrada of [
  "01-Outra filial",
  "02-Bracell",
  "99-Bracell",
  "Brac",
  "Filial inexistente",
  "",
]) {
  const resultado = conciliar(entrada);

  assert.equal(resultado.conciliados, 0);
  assert.equal(resultado.bloqueados, 1);

  console.log(
    "APROVADO: entrada rejeitada:",
    JSON.stringify(entrada)
  );
}

// Codigos equivalentes em empresas distintas.

const codigoDuplicado = {
  ...outra,
  codigo: "001",
};

for (const entrada of ["1", "01", "001"]) {
  const resultado = conciliar(
    entrada,
    [bracell, codigoDuplicado]
  );

  assert.equal(resultado.conciliados, 0);

  assert(
    resultado.erros[0].problemas.some(
      p => /ambigua/.test(p)
    )
  );

  console.log(
    "APROVADO: codigo ambiguo bloqueado:",
    entrada
  );
}

// Codigo e nome juntos podem resolver a ambiguidade.

assert.equal(
  conciliar(
    "01-Bracell",
    [bracell, codigoDuplicado]
  ).conciliados,
  1
);

// Nome duplicado.

const nomeDuplicado = {
  ...outra,
  nome: "BRACELL",
};

assert.equal(
  conciliar(
    "Bracell",
    [bracell, nomeDuplicado]
  ).conciliados,
  0
);

// Codigo e nome iguais em empresas distintas.

const duplicada = {
  ...outra,
  codigo: "01",
  nome: "Bracell",
};

assert.equal(
  conciliar(
    "01-Bracell",
    [bracell, duplicada]
  ).conciliados,
  0
);

// Filial existente, mas fora do catalogo autorizado.

for (const entrada of [
  "02",
  "2",
  "Outra filial",
  "02-Outra filial",
]) {
  assert.equal(
    conciliar(
      entrada,
      [bracell]
    ).conciliados,
    0
  );
}

// A flexibilidade nao se aplica a matriculas.

assert.equal(
  conciliar(
    "Bracell",
    [bracell],
    { matricula: "3" }
  ).conciliados,
  0
);

// Nome do motorista continua sendo conferido.

assert.equal(
  conciliar(
    "Bracell",
    [bracell],
    { nome: "OUTRO MOTORISTA" }
  ).conciliados,
  0
);

console.log("APROVADO: matricula rigorosa preservada.");
console.log("APROVADO: identidade do motorista preservada.");
console.log("APROVADO: ambiguidades bloqueadas.");
console.log("APROVADO: filiais externas bloqueadas.");
console.log("IDENTIFICACAO FLEXIVEL APROVADA.");
console.log("NENHUMA GRAVACAO OU CONEXAO CORPORATIVA.");
