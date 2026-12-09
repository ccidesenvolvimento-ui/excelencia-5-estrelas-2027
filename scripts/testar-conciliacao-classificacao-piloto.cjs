"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  prepararConciliacao,
  validarResultadoConciliacao,
  conciliarClassificacaoInicialPiloto
} = require(
  "./rh0034/conciliar-classificacao-piloto.cjs"
);

const entrada = {
  colaboradorId:
    "84000000-0000-4000-8000-000000000099",
  operacaoId:
    "abcdef12-1234-4567-89ab-123456789abc"
};

const confirmado = {
  estado: "confirmada",
  colaboradorId: entrada.colaboradorId,
  operacaoId: entrada.operacaoId,
  historicoId: entrada.operacaoId,
  categoriaId: 6,
  status: "automatica",
  competenciaInicio: "2027-01-01",
  confirmacaoComprovada: true,
  gravacaoExecutada: true,
  reenvioAutomaticoPermitido: false
};

const ausente = {
  estado: "nao_localizada",
  confirmacaoComprovada: false,
  reenvioAutomaticoPermitido: false
};

let total = 0;

function aprovado(nome) {

  total++;

  console.log(
    `APROVADO [${total}]: ${nome}`
  );

}

async function executar() {

  const parametros =
    prepararConciliacao(entrada);

  assert.deepEqual(parametros, entrada);

  aprovado("Parametros validos");

  assert.throws(() =>
    prepararConciliacao({
      ...entrada,
      usuarioId: entrada.colaboradorId
    })
  );

  aprovado("Identidade externa recusada");

  assert.throws(() =>
    prepararConciliacao({
      ...entrada,
      gravacaoAutorizada: true
    })
  );

  aprovado("Flag de escrita recusada");

  assert.throws(() =>
    prepararConciliacao({
      ...entrada,
      operacaoId: "invalido"
    })
  );

  aprovado("Operacao invalida recusada");

  assert.throws(() =>
    prepararConciliacao({
      ...entrada,
      colaboradorId: null
    })
  );

  aprovado("Colaborador invalido recusado");

  const resposta =
    validarResultadoConciliacao(
      confirmado,
      parametros
    );

  assert.equal(
    resposta.confirmacaoComprovada,
    true
  );

  assert.equal(
    resposta.resultadoDesconhecido,
    false
  );

  aprovado("Confirmacao consistente aceita");

  const naoLocalizada =
    validarResultadoConciliacao(
      ausente,
      parametros
    );

  assert.equal(
    naoLocalizada.resultadoDesconhecido,
    true
  );

  assert.equal(
    naoLocalizada.reenvioAutomaticoPermitido,
    false
  );

  aprovado("Ausencia nao autoriza reenvio");

  for (const [nome, alteracao] of [

    [
      "Operacao divergente",
      { operacaoId: entrada.colaboradorId }
    ],

    [
      "Historico divergente",
      { historicoId: entrada.colaboradorId }
    ],

    [
      "Colaborador divergente",
      { colaboradorId: entrada.operacaoId }
    ],

    [
      "Confirmacao sem comprovacao",
      { confirmacaoComprovada: false }
    ],

    [
      "Confirmacao sem gravacao",
      { gravacaoExecutada: false }
    ],

    [
      "Competencia divergente",
      { competenciaInicio: "2027-02-01" }
    ],

    [
      "Categoria inexistente",
      { categoriaId: 9 }
    ],

    [
      "Categoria textual",
      { categoriaId: "6" }
    ],

    [
      "Status desconhecido",
      { status: "pendente" }
    ],

    [
      "Nao participante com categoria",
      { status: "nao_participa" }
    ],

    [
      "Reenvio autorizado indevidamente",
      { reenvioAutomaticoPermitido: true }
    ]

  ]) {

    assert.throws(() =>
      validarResultadoConciliacao(
        {
          ...confirmado,
          ...alteracao
        },
        parametros
      )
    );

    aprovado(nome + " recusado");

  }

  const exclusao =
    validarResultadoConciliacao(
      {
        ...confirmado,
        categoriaId: null,
        status: "nao_participa"
      },
      parametros
    );

  assert.equal(exclusao.categoriaId, null);

  aprovado("Nao participante consistente");

  assert.throws(() =>
    validarResultadoConciliacao(
      {
        ...ausente,
        gravacaoExecutada: true
      },
      parametros
    )
  );

  aprovado("Ausencia com escrita recusada");

  await assert.rejects(
    conciliarClassificacaoInicialPiloto({
      accessToken: "",
      entrada,
      env: {}
    }),
    /Autenticacao obrigatoria/
  );

  aprovado("Autenticacao obrigatoria");

  await assert.rejects(
    conciliarClassificacaoInicialPiloto({
      accessToken: "token-ficticio",
      entrada,
      env: {}
    }),
    /Conciliacao de classificacao nao autorizada/
  );

  aprovado("Conciliacao bloqueada por padrao");

  const codigo = fs.readFileSync(
    path.join(
      __dirname,
      "rh0034",
      "conciliar-classificacao-piloto.cjs"
    ),
    "utf8"
  );

  assert.ok(
    codigo.includes(
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
    )
  );

  assert.ok(
    !codigo.includes(
      'cliente.query("COMMIT")'
    )
  );

  assert.ok(
    !codigo.includes(
      ".classificar_inicial_restrita("
    )
  );

  assert.match(
    codigo,
    /\.conciliar_classificacao_vinculada\(\s*\$1::uuid,\s*\$2::uuid,\s*\$3::uuid/
  );

  assert.doesNotMatch(
    codigo,
    /\.confirmar_classificacao_vinculada\(/
  );

  assert.doesNotMatch(
    codigo,
    /\.encerrar_classificacao_vinculada\(/
  );

  aprovado("Gateway exclusivamente de consulta");

  assert.equal(total, 23);

  console.log(
    `TOTAL DE TESTES DE CONCILIACAO: ${total}`
  );

}

executar().catch(erro => {

  console.error(erro.stack);

  process.exitCode = 1;

});
