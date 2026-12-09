"use strict";

const assert = require("node:assert/strict");

const {
  planejarHistoricoClassificacao: planejar
} = require("./rh0034/planejar-historico-classificacao.cjs");

const {
  validarCategoriasHistoricas: validar
} = require("./importacoes/validar-categorias-historicas.cjs");

let total = 0;

function testar(nome, executar) {
  executar();
  total++;
  console.log(`APROVADO [${total}]: ${nome}`);
}

const categorias = [
  { id: 1, nome: "Florestal" },
  { id: 2, nome: "Sucro" },
  { id: 3, nome: "Mineração" },
  { id: 4, nome: "Bebidas" },
  { id: 5, nome: "Rodoviário – Cavalo Mecânico" },
  { id: 6, nome: "Motoristas de Truck/Toco" },
  { id: 7, nome: "E-commerce" },
  { id: 8, nome: "Operadores de Máquinas e Tratores" }
];

const pessoa = {
  id: "ficticio-C",
  funcao: "Motorista de Truck",
  categoria_id: null,
  participa_programa: false,
  categorizacao_status: "pendente"
};

const base = {
  colaborador: pessoa,
  decisao: {
    tipo: "automatica",
    categoriaId: 6
  },
  competenciaInicio: "2027-01-01",
  motivo: "Classificacao conforme funcao homologada",
  historico: [],
  notas: [],
  historicoCompleto: true,
  notasCompletas: true
};

function materializarHistorico(entrada) {

  const plano = planejar(entrada);

  assert.equal(plano.estado, "planejada");
  assert.equal(plano.gravacaoAutorizada, false);

  const periodos = entrada.historico.map(item =>
    plano.encerrar?.id === item.id
      ? {
          ...item,
          competencia_fim: plano.encerrar.competencia_fim
        }
      : { ...item }
  );

  periodos.push({
    id: "novo-historico-ficticio",
    ...plano.inserir
  });

  return periodos;
}

function conferir(historicos, competencia, segmento) {

  return validar(
    [{
      linha: 2,
      colaboradorId: pessoa.id,
      competencia,
      segmento
    }],
    historicos,
    categorias
  );

}

testar("Primeira classificacao permite nota no segmento correto", () => {

  const h = materializarHistorico(base);

  const r = conferir(
    h,
    "2027-01-01",
    "Motoristas de Truck/Toco"
  );

  assert.equal(r.aprovados, 1);
  assert.equal(r.bloqueados, 0);

});

testar("Primeira classificacao bloqueia segmento incorreto", () => {

  const r = conferir(
    materializarHistorico(base),
    "2027-01-01",
    "Florestal"
  );

  assert.equal(r.bloqueados, 1);

});

testar("Competencia anterior a primeira vigencia bloqueada", () => {

  const h = materializarHistorico({
    ...base,
    competenciaInicio: "2027-03-01"
  });

  assert.equal(
    conferir(
      h,
      "2027-02-01",
      "Motoristas de Truck/Toco"
    ).bloqueados,
    1
  );

});

const mudanca = {
  ...base,
  colaborador: {
    ...pessoa,
    categoria_id: 1,
    participa_programa: true,
    categorizacao_status: "manual"
  },
  decisao: {
    tipo: "manual",
    categoriaId: 6
  },
  competenciaInicio: "2027-05-01",
  historico: [{
    id: "historico-anterior",
    colaborador_id: pessoa.id,
    categoria_id: 1,
    origem: "manual",
    competencia_inicio: "2027-01-01",
    competencia_fim: null
  }],
  notas: [{
    colaborador_id: pessoa.id,
    competencia: "2027-04-01"
  }]
};

testar("Abril preserva categoria Florestal", () => {

  const r = conferir(
    materializarHistorico(mudanca),
    "2027-04-01",
    "Florestal"
  );

  assert.equal(r.aprovados, 1);

});

testar("Maio reconhece nova categoria Truck/Toco", () => {

  const r = conferir(
    materializarHistorico(mudanca),
    "2027-05-01",
    "Motoristas de Truck/Toco"
  );

  assert.equal(r.aprovados, 1);

});

testar("Nova categoria nao substitui historico anterior", () => {

  const r = conferir(
    materializarHistorico(mudanca),
    "2027-04-01",
    "Motoristas de Truck/Toco"
  );

  assert.equal(r.bloqueados, 1);

});

testar("Categoria anterior nao permanece apos nova vigencia", () => {

  const r = conferir(
    materializarHistorico(mudanca),
    "2027-05-01",
    "Florestal"
  );

  assert.equal(r.bloqueados, 1);

});

testar("Nao participante permanece impedido de importar notas", () => {

  const h = materializarHistorico({
    ...base,
    colaborador: {
      ...pessoa,
      funcao: "Manobrista"
    },
    decisao: {
      tipo: "nao_participa",
      categoriaId: null
    }
  });

  const r = conferir(
    h,
    "2027-01-01",
    "Motoristas de Truck/Toco"
  );

  assert.equal(r.bloqueados, 1);

});

testar("Alteracao com nota posterior permanece bloqueada", () => {

  assert.throws(
    () => planejar({
      ...mudanca,
      notas: [{
        colaborador_id: pessoa.id,
        competencia: "2027-06-01"
      }]
    }),
    /possui notas existentes/
  );

});

testar("Integracao nao autoriza persistencia", () => {

  const r = conferir(
    materializarHistorico(base),
    "2027-01-01",
    "Motoristas de Truck/Toco"
  );

  assert.equal(r.somenteLeitura, true);
  assert.equal(r.podeGravar, false);
  assert.equal(r.gravacaoExecutada, false);

});

assert.equal(total, 10);

console.log(`TOTAL DE TESTES APROVADOS: ${total}`);
console.log("SEM CONEXAO OU GRAVACAO NO BANCO.");
