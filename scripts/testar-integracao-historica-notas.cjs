"use strict";

const assert = require("node:assert/strict");

const {
  conciliarNotas,
} = require("./importacoes/conciliar-notas.cjs");

const {
  validarCategoriasHistoricas,
} = require("./importacoes/validar-categorias-historicas.cjs");

const empresa = "empresa-ficticia";
const filial = "filial-ficticia";
const pessoa = "motorista-ficticio";

const categorias = [
  { id: 1, nome: "Florestal" },
  { id: 2, nome: "Sucro" },
];

const filiais = [{
  id: filial,
  empresa_id: empresa,
  codigo: "001",
  nome: "FILIAL FICTICIA",
}];

const colaboradores = [{
  id: pessoa,
  empresa_id: empresa,
  filial_id: filial,
  matricula: "001",
  nome: "PESSOA FICTICIA",
  participa_programa: true,
  categoria_id: 2,
}];

const registros = [{
  linha: 3,
  filial: "001",
  nome: "PESSOA FICTICIA",
  matricula: "001",
  segmento: "Florestal",
  competencia: "2027-01-01",
  nota: 85,
  fonteDirigibilidade: null,
}];

const atual = conciliarNotas(
  registros,
  filiais,
  colaboradores,
  categorias,
  [filial]
);

assert.equal(atual.bloqueados, 1);

const historica = conciliarNotas(
  registros,
  filiais,
  colaboradores,
  categorias,
  [filial],
  { usarHistorico: true }
);

assert.equal(historica.conciliados, 1);
assert.equal(historica.registros[0].linha, 3);
assert.equal(historica.registros[0].segmento, "Florestal");

const historicos = [{
  colaborador_id: pessoa,
  categoria_id: 1,
  origem: "manual",
  competencia_inicio: "2027-01-01",
  competencia_fim: "2027-01-31",
}];

const validacao = validarCategoriasHistoricas(
  historica.registros,
  historicos,
  categorias
);

assert.equal(validacao.aprovados, 1);
assert.equal(validacao.bloqueados, 0);

const historicoIncorreto = validarCategoriasHistoricas(
  historica.registros,
  [{
    ...historicos[0],
    categoria_id: 2,
  }],
  categorias
);

assert.equal(historicoIncorreto.bloqueados, 1);

const historicoAusente = validarCategoriasHistoricas(
  historica.registros,
  [],
  categorias
);

assert.equal(historicoAusente.bloqueados, 1);

assert.equal(historica.gravacaoExecutada, false);
assert.equal(validacao.gravacaoExecutada, false);

console.log("APROVADO: categoria atual divergente detectada.");
console.log("APROVADO: categoria historica correta aceita.");
console.log("APROVADO: linha e segmento preservados.");
console.log("APROVADO: historico incorreto bloqueado.");
console.log("APROVADO: historico ausente bloqueado.");
console.log("SEM CONSULTA OU GRAVACAO CORPORATIVA.");
