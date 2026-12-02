"use strict";

const assert = require("node:assert/strict");
const {
  validarCategoriasHistoricas: validar,
} = require(
  "./importacoes/validar-categorias-historicas.cjs"
);

const categorias = [
  { id: 1, nome: "Florestal" },
  { id: 2, nome: "Sucro" },
];

const historico = [
  {
    colaborador_id: "pessoa-ficticia",
    competencia_inicio: "2027-01-01",
    competencia_fim: "2027-01-31",
    categoria_id: 1,
    origem: "manual",
  },
  {
    colaborador_id: "pessoa-ficticia",
    competencia_inicio: "2027-02-01",
    competencia_fim: null,
    categoria_id: 2,
    origem: "manual",
  },
];

const janeiro = {
  linha: 3,
  colaboradorId: "pessoa-ficticia",
  competencia: "2027-01-01",
  segmento: "Florestal",
};

const fevereiro = {
  ...janeiro,
  linha: 4,
  competencia: "2027-02-01",
  segmento: "Sucro",
};

const correto = validar(
  [janeiro, fevereiro],
  historico,
  categorias
);

assert.equal(correto.aprovados, 2);
assert.equal(correto.bloqueados, 0);
assert.equal(correto.podeGravar, false);

const antigo = validar(
  [{ ...janeiro, segmento: "Sucro" }],
  historico,
  categorias
);

assert.equal(antigo.bloqueados, 1);

const ausente = validar(
  [janeiro],
  [],
  categorias
);

assert.equal(ausente.bloqueados, 1);

const naoParticipa = validar(
  [janeiro],
  [{
    ...historico[0],
    categoria_id: null,
    origem: "nao_participa",
  }],
  categorias
);

assert.equal(naoParticipa.bloqueados, 1);

assert.throws(
  () => validar(
    [janeiro],
    [
      historico[0],
      {
        ...historico[0],
        competencia_inicio: "2027-01-15",
      },
    ],
    categorias
  ),
  /sobrepostos/
);

assert.throws(
  () => validar(
    [janeiro, janeiro],
    historico,
    categorias
  ),
  /repetido/
);

assert.throws(
  () => validar(
    [janeiro],
    [{
      ...historico[0],
      competencia_fim: "2027-02-30",
    }],
    categorias
  ),
  /impossivel/
);

assert.equal(correto.gravacaoExecutada, false);

console.log("APROVADO: janeiro usa categoria historica.");
console.log("APROVADO: fevereiro usa nova categoria.");
console.log("APROVADO: categoria atual nao substitui antiga.");
console.log("APROVADO: historico ausente bloqueado.");
console.log("APROVADO: nao participante bloqueado.");
console.log("APROVADO: periodos sobrepostos rejeitados.");
console.log("APROVADO: duplicidade rejeitada.");
console.log("APROVADO: data impossivel rejeitada.");
console.log("SEM CONEXAO OU GRAVACAO CORPORATIVA.");
