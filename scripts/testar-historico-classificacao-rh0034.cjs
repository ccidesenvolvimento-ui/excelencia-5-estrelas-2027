"use strict";

const assert = require("node:assert/strict");

const {
  planejarHistoricoClassificacao: planejar
} = require("./rh0034/planejar-historico-classificacao.cjs");

let total = 0;

function testar(nome, executar) {
  executar();
  total++;
  console.log(`APROVADO [${total}]: ${nome}`);
}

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
  motivo: "Classificacao conforme regra homologada",
  historico: [],
  notas: [],
  historicoCompleto: true,
  notasCompletas: true
};

const historico = {
  id: "historico-ficticio",
  colaborador_id: pessoa.id,
  categoria_id: 1,
  origem: "manual",
  competencia_inicio: "2027-01-01",
  competencia_fim: null
};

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
  historico: [historico],
  notas: [
    {
      colaborador_id: pessoa.id,
      competencia: "2027-04-01"
    }
  ]
};

function rejeitar(entrada, mensagem) {
  assert.throws(
    () => planejar(entrada),
    mensagem
  );
}

testar("Primeira classificacao cria vigencia", () => {
  const r = planejar(base);
  assert.equal(r.estado, "planejada");
  assert.equal(r.encerrar, null);
  assert.equal(r.inserir.categoria_id, 6);
  assert.equal(r.inserir.competencia_inicio, "2027-01-01");
});

testar("Mudanca preserva competencia anterior", () => {
  const r = planejar(mudanca);
  assert.equal(r.encerrar.competencia_fim, "2027-04-01");
  assert.equal(r.inserir.competencia_inicio, "2027-05-01");
  assert.equal(r.inserir.categoria_id, 6);
});

testar("Nota anterior nao impede nova vigencia", () => {
  assert.equal(
    planejar(mudanca).estado,
    "planejada"
  );
});

testar("Nota na competencia inicial bloqueia", () => {
  rejeitar({
    ...mudanca,
    notas: [{
      colaborador_id: pessoa.id,
      competencia: "2027-05-01"
    }]
  }, /possui notas existentes/);
});

testar("Nota posterior bloqueia", () => {
  rejeitar({
    ...mudanca,
    notas: [{
      colaborador_id: pessoa.id,
      competencia: "2027-07-01"
    }]
  }, /possui notas existentes/);
});

testar("Alteracao no inicio existente bloqueia", () => {
  rejeitar({
    ...mudanca,
    competenciaInicio: "2027-01-01"
  }, /mesma competencia inicial/);
});

testar("Alteracao retroativa bloqueada", () => {
  rejeitar({
    ...mudanca,
    competenciaInicio: "2027-01-01",
    historico: [{
      ...historico,
      competencia_inicio: "2027-02-01"
    }]
  }, /retroativa/);
});

testar("Historico incompleto bloqueia", () => {
  rejeitar({
    ...base,
    historicoCompleto: false
  }, /incompletas/);
});

testar("Consulta de notas incompleta bloqueia", () => {
  rejeitar({
    ...base,
    notasCompletas: false
  }, /incompletas/);
});

testar("Historico de outro colaborador bloqueia", () => {
  rejeitar({
    ...mudanca,
    historico: [{
      ...historico,
      colaborador_id: "externo"
    }]
  }, /historico invalido/);
});

testar("Nota de outro colaborador bloqueia", () => {
  rejeitar({
    ...mudanca,
    notas: [{
      colaborador_id: "externo",
      competencia: "2027-04-01"
    }]
  }, /Nota externa/);
});

testar("Periodos sobrepostos bloqueados", () => {
  rejeitar({
    ...mudanca,
    historico: [
      historico,
      {
        ...historico,
        id: "segundo",
        competencia_inicio: "2027-03-01"
      }
    ]
  }, /Sobreposicao/);
});

testar("Lacuna historica bloqueada", () => {
  rejeitar({
    ...mudanca,
    historico: [
      {
        ...historico,
        competencia_fim: "2027-02-01"
      },
      {
        ...historico,
        id: "segundo",
        competencia_inicio: "2027-04-01"
      }
    ]
  }, /Lacuna/);
});

testar("Historico duplicado bloqueado", () => {
  rejeitar({
    ...mudanca,
    historico: [historico, historico]
  }, /duplicado/);
});

testar("Cadastro divergente bloqueia", () => {
  rejeitar({
    ...mudanca,
    colaborador: {
      ...mudanca.colaborador,
      categoria_id: 2
    }
  }, /diverge/);
});

testar("Cadastro classificado sem historico bloqueia", () => {
  rejeitar({
    ...mudanca,
    historico: []
  }, /sem historico/);
});

testar("Notas sem historico bloqueiam", () => {
  rejeitar({
    ...base,
    notas: [{
      colaborador_id: pessoa.id,
      competencia: "2027-01-01"
    }]
  }, /Notas existentes sem historico/);
});

testar("Vigencia encerrada exige revisao", () => {
  rejeitar({
    ...mudanca,
    historico: [{
      ...historico,
      competencia_fim: "2027-04-01"
    }]
  }, /sem vigencia aberta/);
});

testar("Classificacao igual nao duplica historico", () => {
  const r = planejar({
    ...mudanca,
    colaborador: {
      ...mudanca.colaborador,
      categoria_id: 6
    },
    historico: [{
      ...historico,
      categoria_id: 6
    }]
  });

  assert.equal(r.estado, "sem_alteracao");
  assert.equal(r.inserir, null);
  assert.equal(r.encerrar, null);
});

testar("Nao participante cria vigencia sem categoria", () => {
  const r = planejar({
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

  assert.equal(r.inserir.categoria_id, null);
  assert.equal(r.inserir.origem, "nao_participa");
  assert.equal(
    r.atualizarCadastro.participa_programa,
    false
  );
});

testar("Planejamento nao modifica entradas", () => {
  const antes = JSON.stringify(mudanca);
  planejar(mudanca);
  assert.equal(JSON.stringify(mudanca), antes);
});

testar("Planejamento nao autoriza gravacao", () => {
  const r = planejar(base);

  assert.equal(r.gravacaoAutorizada, false);
  assert.equal(r.gravacaoExecutada, false);
  assert.equal(r.exigeRevalidacaoTransacional, true);
  assert.equal(r.exigeAuditoria, true);
});

assert.equal(total, 22);

console.log(`TOTAL DE TESTES APROVADOS: ${total}`);
console.log("SEM CONEXAO OU GRAVACAO NO BANCO.");
