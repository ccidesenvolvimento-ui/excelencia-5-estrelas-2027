"use strict";

const assert = require("node:assert/strict");

const {
  criarEnvelopeTemporalNotas,
} = require(
  "./importacoes/envelope-temporal-notas.cjs"
);

const {
  montarRegistroPreparacao,
  persistirEnvelopePreparacaoNotas,
} = require(
  "./importacoes/persistir-envelope-preparacao-notas.cjs"
);

const USUARIO =
  "80000000-0000-4000-8000-000000000001";

const OUTRO =
  "80000000-0000-4000-8000-000000000002";

const CHAVE = Buffer.alloc(32, 0x51);
const AGORA = 1796200000000;
const TTL = 300000;

const vinculo = {
  versao: 1,
  usuarioId: USUARIO,
  tipo: "produtividade",
  arquivoNome: "produtividade.xlsx",
  sha256: "a".repeat(64),
  resumoRegistros: "b".repeat(64),
  assinatura: "c".repeat(64),
  quantidade: 1,
  somenteIntegridade: true,
  coberturaGlobalVerificada: false,
  podeGravar: false,
  gravacaoExecutada: false,
};

const envelope = criarEnvelopeTemporalNotas({
  vinculoConfiavel: vinculo,
  chave: CHAVE,
  agoraMs: AGORA,
});

const entrada = {
  envelope,
  usuarioId: USUARIO,
  chave: CHAVE,
  agoraMs: AGORA + 1,
};

async function executar() {
  const registro = montarRegistroPreparacao(entrada);

  assert.match(registro.identificador, /^[a-f0-9]{32}$/);
  assert.equal(registro.usuario_id, USUARIO);
  assert.equal(registro.tipo, "produtividade");
  assert.equal(registro.arquivo_nome, "produtividade.xlsx");
  assert.equal(registro.sha256, vinculo.sha256);
  assert.equal(
    registro.resumo_registros,
    vinculo.resumoRegistros
  );
  assert.equal(
    registro.assinatura_vinculo,
    vinculo.assinatura
  );
  assert.equal(registro.quantidade, 1);
  assert.equal(Date.parse(registro.criado_em), AGORA);
  assert.equal(
    Date.parse(registro.expira_em),
    AGORA + TTL
  );
  assert.equal(registro.consumido_em, undefined);
  assert.equal(registro.importacao_id, undefined);

  console.log("APROVADO: mapeamento PostgreSQL.");

  let chamadas = 0;
  let capturado = null;

  const resultado = await persistirEnvelopePreparacaoNotas({
    ...entrada,
    inserir: async item => {
      chamadas++;
      capturado = item;
      assert.equal(Object.isFrozen(item), true);
      return { identificador: item.identificador };
    },
  });

  assert.equal(chamadas, 1);
  assert.deepEqual(capturado, registro);
  assert.equal(resultado.persistenciaConfirmada, true);
  assert.equal(resultado.expiraEm, AGORA + TTL);
  assert.equal(resultado.podeGravar, false);
  assert.equal(resultado.gravacaoExecutada, false);
  assert.equal(resultado.envelope, undefined);
  assert.equal(resultado.assinatura, undefined);

  console.log("APROVADO: persistencia simulada.");

  async function rejeitar(nome, alteracoes) {
    const anterior = chamadas;

    await assert.rejects(() =>
      persistirEnvelopePreparacaoNotas({
        ...entrada,
        inserir: async item => {
          chamadas++;
          return { identificador: item.identificador };
        },
        ...alteracoes,
      })
    );

    assert.equal(
      chamadas,
      anterior,
      `Persistencia indevida: ${nome}`
    );

    console.log("APROVADO:", nome);
  }

  await rejeitar("usuario divergente", {
    usuarioId: OUTRO,
  });

  await rejeitar("envelope expirado", {
    agoraMs: AGORA + TTL,
  });

  await rejeitar("envelope adulterado", {
    envelope: envelope.slice(0, -1) +
      (envelope.endsWith("0") ? "1" : "0"),
  });

  await rejeitar("chave divergente", {
    chave: Buffer.alloc(32, 0x52),
  });

  await rejeitar("gateway ausente", {
    inserir: null,
  });

  await assert.rejects(() =>
    persistirEnvelopePreparacaoNotas({
      ...entrada,
      inserir: async () => {
        throw new Error("Banco indisponivel.");
      },
    })
  );

  await assert.rejects(() =>
    persistirEnvelopePreparacaoNotas({
      ...entrada,
      inserir: async () => ({
        identificador: "outro",
      }),
    })
  );

  console.log("APROVADO: falhas de banco bloqueadas.");
  console.log("APROVADO: retorno sem dados sensiveis.");
  console.log("CONTRATO NODE DE PERSISTENCIA APROVADO.");
  console.log("SEM GRAVACAO REAL OU HTTP.");
}

executar().catch(erro => {
  console.error("FALHA:", erro);
  process.exitCode = 1;
});
