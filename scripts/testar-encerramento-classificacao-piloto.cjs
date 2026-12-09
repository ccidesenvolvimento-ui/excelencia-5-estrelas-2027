"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");

const {
  prepararEncerramento,
  validarResultadoEncerramento,
  encerrarClassificacaoInicialPiloto
} = require(
  "./rh0034/encerrar-classificacao-piloto.cjs"
);

const referencia = Object.freeze({
  colaboradorId:
    "84000000-0000-4000-8000-000000000099",
  operacaoId:
    "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1"
});

const encerrada = Object.freeze({
  ...referencia,
  estado: "encerrada_sem_confirmacao",
  confirmacaoComprovada: false,
  encerramentoRegistrado: true,
  gravacaoExecutada: false,
  reenvioAutomaticoPermitido: false
});

const confirmada = Object.freeze({
  ...referencia,
  estado: "confirmada",
  historicoId: referencia.operacaoId,
  categoriaId: 6,
  status: "automatica",
  competenciaInicio: "2027-01-01",
  confirmacaoComprovada: true,
  gravacaoExecutada: true,
  reenvioAutomaticoPermitido: false
});

let total = 0;

async function teste(nome, executar) {

  await executar();

  total++;

  console.log(
    `APROVADO [${total}]: ${nome}`
  );

}

async function executar() {

  await teste("Referencia valida", () => {

    assert.deepEqual(
      prepararEncerramento(referencia),
      referencia
    );

  });

  await teste("Identidade externa rejeitada", () => {

    assert.throws(() =>
      prepararEncerramento({
        ...referencia,
        usuarioId: referencia.colaboradorId
      })
    );

  });

  await teste("Operacao invalida rejeitada", () => {

    assert.throws(() =>
      prepararEncerramento({
        ...referencia,
        operacaoId: "invalida"
      })
    );

  });

  await teste("Colaborador invalido rejeitado", () => {

    assert.throws(() =>
      prepararEncerramento({
        ...referencia,
        colaboradorId: "invalido"
      })
    );

  });

  await teste("Encerramento consistente", () => {

    assert.deepEqual(
      validarResultadoEncerramento(
        encerrada,
        referencia
      ),
      encerrada
    );

  });

  await teste("Confirmacao anterior consistente", () => {

    assert.deepEqual(
      validarResultadoEncerramento(
        confirmada,
        referencia
      ),
      confirmada
    );

  });

  const invalidos = [

    [
      "Ausencia nao comprova encerramento",
      {
        ...encerrada,
        estado: "nao_localizada"
      }
    ],

    [
      "Operacao divergente",
      {
        ...encerrada,
        operacaoId:
          "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2"
      }
    ],

    [
      "Colaborador divergente",
      {
        ...encerrada,
        colaboradorId:
          "84000000-0000-4000-8000-000000000098"
      }
    ],

    [
      "Encerramento nao registrado",
      {
        ...encerrada,
        encerramentoRegistrado: false
      }
    ],

    [
      "Encerramento com classificacao gravada",
      {
        ...encerrada,
        gravacaoExecutada: true
      }
    ],

    [
      "Encerramento com confirmacao indevida",
      {
        ...encerrada,
        confirmacaoComprovada: true
      }
    ],

    [
      "Reenvio automatico proibido",
      {
        ...encerrada,
        reenvioAutomaticoPermitido: true
      }
    ],

    [
      "Campo inesperado rejeitado",
      {
        ...encerrada,
        usuarioId: referencia.colaboradorId
      }
    ],

    [
      "Confirmacao sem historico",
      {
        ...confirmada,
        historicoId: null
      }
    ],

    [
      "Confirmacao sem comprovacao",
      {
        ...confirmada,
        confirmacaoComprovada: false
      }
    ],

    [
      "Confirmacao sem gravacao",
      {
        ...confirmada,
        gravacaoExecutada: false
      }
    ],

    [
      "Competencia divergente",
      {
        ...confirmada,
        competenciaInicio: "2027-02-01"
      }
    ],

    [
      "Categoria inexistente",
      {
        ...confirmada,
        categoriaId: 99
      }
    ],

    [
      "Categoria textual",
      {
        ...confirmada,
        categoriaId: "6"
      }
    ],

    [
      "Status desconhecido",
      {
        ...confirmada,
        status: "pendente"
      }
    ],

    [
      "Nao participante com categoria",
      {
        ...confirmada,
        status: "nao_participa"
      }
    ]

  ];

  for (const [nome, resultado] of invalidos) {

    await teste(nome, () => {

      assert.throws(() =>
        validarResultadoEncerramento(
          resultado,
          referencia
        )
      );

    });

  }

  await teste("Nao participante consistente", () => {

    const resultado = {
      ...confirmada,
      status: "nao_participa",
      categoriaId: null
    };

    assert.deepEqual(
      validarResultadoEncerramento(
        resultado,
        referencia
      ),
      resultado
    );

  });

  await teste("Encerramento bloqueado por padrao", async () => {

    await assert.rejects(
      encerrarClassificacaoInicialPiloto({
        accessToken: "ficticio",
        entrada: referencia,
        env: {}
      }),
      /nao autorizado/
    );

  });

  await teste("Flag dedicada obrigatoria", async () => {

    await assert.rejects(
      encerrarClassificacaoInicialPiloto({
        accessToken: "ficticio",
        entrada: referencia,
        env: {
          EXCELENCIA_RH0034_CLASSIFICACAO_PERSISTENCIA_LAB:
            "true"
        }
      }),
      /nao autorizado/
    );

  });

  await teste("Autenticacao obrigatoria", async () => {

    await assert.rejects(
      encerrarClassificacaoInicialPiloto({
        entrada: referencia,
        env: {
          EXCELENCIA_RH0034_CLASSIFICACAO_PERSISTENCIA_LAB:
            "true",
          EXCELENCIA_RH0034_CLASSIFICACAO_ENCERRAMENTO_LAB:
            "true"
        }
      }),
      /Autenticacao obrigatoria/
    );

  });

  const fonte = fs.readFileSync(
    require.resolve(
      "./rh0034/encerrar-classificacao-piloto.cjs"
    ),
    "utf8"
  );

  await teste("Consulta SQL parametrizada", () => {

    assert.match(
      fonte,
      /\.encerrar_classificacao_vinculada\(\s*\$1::uuid,\s*\$2::uuid,\s*\$3::uuid/
    );

  });

  await teste("COMMIT antecede comprovacao", () => {

    const commit = fonte.indexOf(
      'await cliente.query("COMMIT")'
    );

    const comprovacao = fonte.indexOf(
      "transacaoComprovada: true"
    );

    assert.ok(commit >= 0);

    assert.ok(comprovacao > commit);

  });

  await teste("Falha durante COMMIT preserva referencia", () => {

    assert.match(
      fonte,
      /falha\.resultadoDesconhecido\s*=\s*commitIniciado/
    );

    assert.match(
      fonte,
      /falha\.referenciaConciliacao/
    );

  });

  await teste("Rollback condicionado ao estado transacional", () => {

    assert.match(
      fonte,
      /if \(transacao && !commitIniciado\)/
    );

    assert.match(
      fonte,
      /await cliente\.query\("ROLLBACK"\)/
    );

  });

  assert.equal(total, 30);

  console.log(
    `TOTAL DE TESTES DE ENCERRAMENTO: ${total}`
  );

  console.log(
    "SEM CONEXAO REAL COM AUTH OU POSTGRESQL."
  );

}

executar().catch(() => {

  console.error(
    "FALHA NA VALIDACAO DO ENCERRAMENTO."
  );

  process.exitCode = 1;

});
