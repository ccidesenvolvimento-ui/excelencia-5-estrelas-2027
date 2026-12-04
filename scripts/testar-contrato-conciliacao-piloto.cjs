"use strict";

const assert = require("node:assert/strict");

const {
  validarReciboConciliacao: validar,
  consultarConfirmacaoPiloto,
} = require(
  "./importacoes/consultar-confirmacao-piloto.cjs"
);

const id = "a".repeat(32);

const confirmado = {
  preparacaoId: id,
  estado: "confirmada",
  importacaoId:
    "85000000-0000-4000-8000-000000000099",
  inseridos: 1,
  preparacaoConsumida: true,
  gravacaoExecutada: true,
  resultadoDefinitivo: true,
};

const pendente = {
  preparacaoId: id,
  estado: "pendente",
  resultadoDefinitivo: false,
  necessitaConciliacao: true,
};

async function executar() {

  const r = validar(id, confirmado);

  assert.equal(r.resultadoDefinitivo, true);
  assert.equal(r.necessitaConciliacao, false);
  assert.equal(r.permiteReenvio, false);
  assert.equal(r.gravacaoExecutada, true);

  console.log("APROVADO: recibo confirmado.");

  for (const estado of [
    "pendente",
    "expirada_sem_consumo_visivel",
  ]) {

    const resultado = validar(id, {
      ...pendente,
      estado,
    });

    assert.equal(resultado.resultadoDefinitivo, false);
    assert.equal(resultado.necessitaConciliacao, true);
    assert.equal(resultado.permiteReenvio, false);

    assert(!Object.hasOwn(
      resultado, "gravacaoExecutada"
    ));

    console.log("APROVADO: " + estado);
  }

  const invalidos = [
    ["Identificador divergente", {
      ...confirmado,
      preparacaoId: "b".repeat(32),
    }],
    ["Importacao invalida", {
      ...confirmado,
      importacaoId: "invalido",
    }],
    ["Quantidade zero", {
      ...confirmado,
      inseridos: 0,
    }],
    ["Quantidade acima do limite", {
      ...confirmado,
      inseridos: 10001,
    }],
    ["Quantidade fracionaria", {
      ...confirmado,
      inseridos: 1.5,
    }],
    ["Consumo inconsistente", {
      ...confirmado,
      preparacaoConsumida: false,
    }],
    ["Gravacao inconsistente", {
      ...confirmado,
      gravacaoExecutada: false,
    }],
    ["Confirmacao nao definitiva", {
      ...confirmado,
      resultadoDefinitivo: false,
    }],
    ["Pendente definitivo", {
      ...pendente,
      resultadoDefinitivo: true,
    }],
    ["Pendente com recibo", {
      ...pendente,
      importacaoId: confirmado.importacaoId,
    }],
    ["Pendente com gravacao", {
      ...pendente,
      gravacaoExecutada: false,
    }],
    ["Pendente com consumo", {
      ...pendente,
      preparacaoConsumida: true,
    }],
    ["Pendente com quantidade", {
      ...pendente,
      inseridos: 1,
    }],
    ["Estado desconhecido", {
      ...pendente,
      estado: "liberada",
    }],
    ["Resposta ausente", null],
  ];

  for (const [nome, resposta] of invalidos) {
    assert.throws(() => validar(id, resposta));
    console.log("APROVADO: " + nome);
  }

  let conexoes = 0;

  const entrada = {
    preparacaoId: id,
    usuarioId:
      "85000000-0000-4000-8000-000000000001",
    conectar: async () => {
      conexoes++;
      throw new Error("Conexao inesperada");
    },
  };

  await assert.rejects(
    consultarConfirmacaoPiloto({
      ...entrada,
      preparacaoId: "invalido",
    })
  );

  await assert.rejects(
    consultarConfirmacaoPiloto({
      ...entrada,
      usuarioId: "invalido",
    })
  );

  assert.equal(conexoes, 0);

  console.log("APROVADO: identificador invalido.");
  console.log("APROVADO: usuario invalido.");

  assert.equal(invalidos.length + 5, 20);

  console.log("20 TESTES DE CONTRATO APROVADOS.");
  console.log("SEM CONEXAO AO BANCO.");
}

executar().catch(erro => {
  console.error(erro);
  process.exitCode = 1;
});
