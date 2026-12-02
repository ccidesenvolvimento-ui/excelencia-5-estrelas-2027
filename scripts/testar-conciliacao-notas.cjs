"use strict";

const assert = require("node:assert/strict");
const {
  conciliarNotas,
} = require("./importacoes/conciliar-notas.cjs");

const filiais = [{
  id: "filial-a",
  empresa_id: "empresa-a",
  codigo: "001",
  nome: "FILIAL TESTE",
}];

const colaboradores = [{
  id: "colaborador-a",
  empresa_id: "empresa-a",
  filial_id: "filial-a",
  matricula: "000123",
  nome: "PESSOA FICTICIA",
  categoria_id: 1,
  participa_programa: true,
}];

const categorias = [
  { id: 1, nome: "Florestal" },
];

const autorizado = ["filial-a"];

const registro = {
  linha: 3,
  filial: "001",
  matricula: "000123",
  nome: "Pessoa Fictícia",
  segmento: "Florestal",
  competencia: "2027-01-01",
  nota: 85.5,
};

function testar(registros, f = filiais, c = colaboradores) {
  return conciliarNotas(
    registros, f, c, categorias, autorizado
  );
}

const valido = testar([registro]);

assert.equal(valido.conciliados, 1);
assert.equal(valido.bloqueados, 0);
assert.equal(valido.registros[0].colaboradorId, "colaborador-a");
assert.equal(valido.registros[0].nota, 85.5);
assert.equal(valido.podeGravar, false);
assert.equal(valido.gravacaoExecutada, false);

const matriculaInexistente = testar([
  { ...registro, matricula: "999999" },
]);
assert.equal(matriculaInexistente.bloqueados, 1);

const nomeDiferente = testar([
  { ...registro, nome: "OUTRA PESSOA" },
]);
assert.equal(nomeDiferente.bloqueados, 1);

const segmentoErrado = testar([
  { ...registro, segmento: "Mineração" },
]);
assert.equal(segmentoErrado.bloqueados, 1);

const duplicados = testar([registro, {
  ...registro,
  linha: 4,
}]);
assert.equal(duplicados.bloqueados, 1);

const naoParticipante = testar(
  [registro],
  filiais,
  [{
    ...colaboradores[0],
    participa_programa: false,
  }]
);
assert.equal(naoParticipante.bloqueados, 1);

const filialAmbigua = conciliarNotas(
  [registro],
  [
    ...filiais,
    {
      id: "filial-b",
      empresa_id: "empresa-b",
      codigo: "001",
      nome: "OUTRA FILIAL",
    },
  ],
  colaboradores,
  categorias,
  ["filial-a", "filial-b"]
);

assert.equal(filialAmbigua.bloqueados, 1);

assert.throws(
  () => conciliarNotas(
    [registro],
    filiais,
    colaboradores,
    categorias,
    ["filial-b"]
  ),
  /inconsistente/
);

console.log("APROVADO: colaborador e filial corretos.");
console.log("APROVADO: matricula inexistente bloqueada.");
console.log("APROVADO: nome divergente bloqueado.");
console.log("APROVADO: categoria divergente bloqueada.");
console.log("APROVADO: duplicidade bloqueada.");
console.log("APROVADO: nao participante bloqueado.");
console.log("APROVADO: filial ambigua bloqueada.");
console.log("APROVADO: acesso fora do escopo bloqueado.");
console.log("SEM LEITURA OU GRAVACAO DE BANCO.");
