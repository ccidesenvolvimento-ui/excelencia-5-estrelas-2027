"use strict";

const assert = require("node:assert/strict");

const {
  proporClassificacao
} = require("./rh0034/decisao-classificacao-piloto.cjs");

const base = {
  colaborador: {
    id: "ficticio",
    categoria_id: null,
    participa_programa: false,
    categorizacao_status: "pendente"
  },
  competenciaInicio: "2027-01-01",
  motivo: "Validacao de regra prioritaria",
  decisao: {
    tipo: "nao_participa",
    categoriaId: null
  }
};

let total = 0;

for (const funcao of [
  "Motorista Truck",
  "Motorista Toco",
  "Motorista Bitruck",
  "Operador de Máquinas",
  "Operador de Tratores",
  "Tratorista"
]) {

  assert.throws(
    () => proporClassificacao({
      ...base,
      colaborador: {
        ...base.colaborador,
        funcao
      }
    }),
    /Exclusao contradiz regra prioritaria/
  );

  total++;

  console.log(
    `APROVADO [${total}]: exclusao bloqueada - ${funcao}`
  );
}

for (const funcao of [
  "Manobrista",
  "Motorista Instrutor",
  "Operador de Empilhadeira"
]) {

  const resultado = proporClassificacao({
    ...base,
    colaborador: {
      ...base.colaborador,
      funcao
    }
  });

  assert.equal(
    resultado.categorizacaoStatus,
    "nao_participa"
  );

  assert.equal(resultado.categoriaId, null);

  assert.equal(
    resultado.participaPrograma,
    false
  );

  total++;

  console.log(
    `APROVADO [${total}]: exclusao obrigatoria - ${funcao}`
  );
}

assert.equal(total, 9);

console.log(`TOTAL DE TESTES APROVADOS: ${total}`);
