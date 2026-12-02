"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");

const {
  criarVinculoPreparacaoNotas,
} = require(
  "./importacoes/vincular-preparacao-notas.cjs"
);

const {
  criarEnvelopeTemporalNotas,
  validarEnvelopeTemporalNotas,
} = require(
  "./importacoes/envelope-temporal-notas.cjs"
);

const USUARIO =
  "80000000-0000-4000-8000-000000000001";
const OUTRO =
  "80000000-0000-4000-8000-000000000002";
const PESSOA =
  "80000000-0000-4000-8000-000000000021";
const FILIAL =
  "80000000-0000-4000-8000-000000000011";

const CHAVE = Buffer.alloc(32, 0x51);
const OUTRA_CHAVE = Buffer.alloc(32, 0x52);
const AGORA = 1796200000000;
const TTL = 5 * 60 * 1000;

const BUFFER = Buffer.from(
  "504b03045052455041524143414f2d4649435449434941",
  "hex"
);

function lote() {
  return {
    tipo: "produtividade",
    arquivoNome: "produtividade.xlsx",
    sha256: createHash("sha256")
      .update(BUFFER)
      .digest("hex"),
    quantidade: 1,
    novasPotenciais: 1,
    registros: [{
      linha: 3,
      colaboradorId: PESSOA,
      filialId: FILIAL,
      competencia: "2027-01-01",
      segmento: "Florestal",
      nota: 85.29,
      fonteDirigibilidade: null,
    }],
    somentePreparacao: true,
    prontoParaRevalidacaoTransacional: true,
    comparacaoNotasVisiveisConcluida: true,
    necessitaAutorizacaoTransacional: true,
    necessitaRevalidacaoTransacional: true,
    coberturaGlobalVerificada: false,
    podeGravar: false,
    gravacaoExecutada: false,
  };
}

const vinculo = criarVinculoPreparacaoNotas({
  usuarioId: USUARIO,
  buffer: BUFFER,
  lote: lote(),
  chave: CHAVE,
});

function emitir(alteracoes = {}) {
  return criarEnvelopeTemporalNotas({
    vinculoConfiavel: vinculo,
    chave: CHAVE,
    agoraMs: AGORA,
    ...alteracoes,
  });
}

function verificar(envelope, alteracoes = {}) {
  return validarEnvelopeTemporalNotas({
    envelope,
    usuarioId: USUARIO,
    chave: CHAVE,
    agoraMs: AGORA + 1,
    ...alteracoes,
  });
}

function rejeitar(nome, executar) {
  assert.throws(executar, Error);
  console.log("APROVADO:", nome);
}

function executar() {
  const envelope = emitir();

  assert.equal(envelope.split(".").length, 2);

  const validado = verificar(envelope);

  assert.equal(validado.expiraEm, AGORA + TTL);
  assert.equal(
    validado.vinculoConfiavel.sha256,
    vinculo.sha256
  );
  assert.equal(validado.podeGravar, false);
  assert.equal(validado.gravacaoExecutada, false);

  console.log("APROVADO: envelope autentico.");

  const envelope2 = emitir();

  assert.notEqual(envelope, envelope2);

  console.log(
    "APROVADO: identificadores distintos."
  );

  const antes = verificar(envelope, {
    agoraMs: AGORA + TTL - 1,
  });

  assert.equal(antes.podeGravar, false);

  console.log(
    "APROVADO: dentro do prazo permitido."
  );

  rejeitar("expiracao exata", () =>
    verificar(envelope, {
      agoraMs: AGORA + TTL,
    })
  );

  rejeitar("expiracao posterior", () =>
    verificar(envelope, {
      agoraMs: AGORA + TTL + 1,
    })
  );

  rejeitar("emissao futura", () =>
    verificar(envelope, {
      agoraMs: AGORA - 1,
    })
  );

  rejeitar("outro usuario", () =>
    verificar(envelope, {
      usuarioId: OUTRO,
    })
  );

  rejeitar("chave divergente", () =>
    verificar(envelope, {
      chave: OUTRA_CHAVE,
    })
  );

  const [payload, assinatura] = envelope.split(".");

  const novaAssinatura =
    (assinatura[0] === "0" ? "1" : "0") +
    assinatura.slice(1);

  rejeitar("assinatura modificada", () =>
    verificar(`${payload}.${novaAssinatura}`)
  );

  const corpo = JSON.parse(
    Buffer.from(payload, "base64url")
      .toString("utf8")
  );

  corpo.vinculo.quantidade = 999;

  const payloadAlterado = Buffer
    .from(JSON.stringify(corpo))
    .toString("base64url");

  rejeitar("quantidade adulterada", () =>
    verificar(`${payloadAlterado}.${assinatura}`)
  );

  rejeitar("sem chave", () =>
    emitir({ chave: null })
  );

  rejeitar("vinculo sem integridade", () =>
    emitir({
      vinculoConfiavel: {
        ...vinculo,
        somenteIntegridade: false,
      },
    })
  );

  rejeitar("envelope ausente", () =>
    verificar(null)
  );

  // Reutilizacao antes do vencimento ainda e possivel.
  // Este teste documenta o limite atual, nao o aprova
  // como seguranca suficiente para gravacao.
  const repetido = verificar(envelope);

  assert.equal(
    repetido.identificador,
    validado.identificador
  );

  assert.equal(repetido.podeGravar, false);

  console.log(
    "LIMITACAO CONHECIDA: replay ainda possivel."
  );

  console.log("TESTES TEMPORAIS APROVADOS.");
  console.log("SEM RPC OU GRAVACAO.");
}

executar();
