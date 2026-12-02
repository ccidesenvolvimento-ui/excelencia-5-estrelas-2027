"use strict";

const assert = require("node:assert/strict");
const {
  compararNotasExistentes,
} = require("./importacoes/comparar-notas-existentes.cjs");

const base = {
  colaboradorId: "pessoa-ficticia",
  competencia: "2027-01-01",
  nota: 85,
  fonteDirigibilidade: null,
};

const nota = {
  id: "nota-ficticia",
  colaborador_id: base.colaboradorId,
  competencia: base.competencia,
  estrela: "produtividade",
  nota: 85,
  fonte_dirigibilidade: null,
};

function comparar(registros, existentes = [], ajustes = []) {
  return compararNotasExistentes(
    "produtividade",
    registros,
    existentes,
    ajustes
  );
}

const nova = comparar([base]);

assert.equal(nova.novasPotenciais, 1);
assert.equal(nova.podeGravar, false);

const igual = comparar([base], [nota]);

assert.equal(igual.inalteradas, 1);
assert.equal(igual.conflitos, 0);

const divergente = comparar(
  [{ ...base, nota: 90 }],
  [nota]
);

assert.equal(divergente.conflitos, 1);

const ajustada = comparar(
  [base],
  [nota],
  [{ nota_mensal_id: nota.id }]
);

assert.equal(ajustada.protegidasPorAjuste, 1);
assert.equal(ajustada.conflitos, 1);

const duplicada = comparar([base, base]);

assert.equal(duplicada.conflitos, 1);

assert.throws(
  () => comparar(
    [base],
    [nota, nota]
  ),
  /duplicada/
);

assert.throws(
  () => comparar(
    [base],
    [],
    [{ nota_mensal_id: "ajuste-inexistente" }]
  ),
  /incompleto/
);

const dirigibilidade = compararNotasExistentes(
  "dirigibilidade",
  [{
    ...base,
    fonteDirigibilidade: "idt",
  }],
  [{
    ...nota,
    estrela: "dirigibilidade",
    fonte_dirigibilidade: "gobrax",
  }],
  []
);

assert.equal(dirigibilidade.conflitos, 1);

assert.equal(nova.gravacaoExecutada, false);
assert.equal(igual.gravacaoExecutada, false);
assert.equal(divergente.gravacaoExecutada, false);

console.log("APROVADO: nota potencialmente nova.");
console.log("APROVADO: nota existente inalterada.");
console.log("APROVADO: nota divergente bloqueada.");
console.log("APROVADO: ajuste administrativo protegido.");
console.log("APROVADO: duplicidade bloqueada.");
console.log("APROVADO: catalogo duplicado bloqueado.");
console.log("APROVADO: historico incompleto bloqueado.");
console.log("APROVADO: fonte de dirigibilidade protegida.");
console.log("NENHUMA GRAVACAO OU CONSULTA CORPORATIVA.");
