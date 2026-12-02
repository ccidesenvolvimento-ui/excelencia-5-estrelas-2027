"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");

const {
  criarVinculoPreparacaoNotas,
} = require("./importacoes/vincular-preparacao-notas.cjs");

const {
  criarEnvelopeTemporalNotas,
} = require("./importacoes/envelope-temporal-notas.cjs");

const {
  revalidarEnvelopeReenvioNotas,
} = require("./importacoes/revalidar-envelope-reenvio-notas.cjs");

const USUARIO =
  "80000000-0000-4000-8000-000000000001";
const OUTRO =
  "80000000-0000-4000-8000-000000000002";
const PESSOA =
  "80000000-0000-4000-8000-000000000021";
const FILIAL =
  "80000000-0000-4000-8000-000000000011";

const CHAVE = Buffer.alloc(32, 0x51);
const AGORA = 1796200000000;
const TTL = 5 * 60 * 1000;

// Fixture sintetica: validacao do contrato integrado.
// O processamento real de XLSX tem teste separado.
const ARQUIVO = Buffer.from(
  "504b03045052455041524143414f2d4649435449434941",
  "hex"
);

function lote() {
  return {
    tipo: "produtividade",
    arquivoNome: "produtividade.xlsx",
    sha256: createHash("sha256")
      .update(ARQUIVO)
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

async function executar() {
  const vinculo = criarVinculoPreparacaoNotas({
    usuarioId: USUARIO,
    buffer: ARQUIVO,
    lote: lote(),
    chave: CHAVE,
  });

  const envelope = criarEnvelopeTemporalNotas({
    vinculoConfiavel: vinculo,
    chave: CHAVE,
    agoraMs: AGORA,
  });

  let reconstrucoes = 0;

  const reconstruir = async () => {
    reconstrucoes++;
    return lote();
  };

  const entrada = {
    envelope,
    usuarioId: USUARIO,
    buffer: Buffer.from(ARQUIVO),
    chave: CHAVE,
    reconstruir,
    agoraMs: AGORA + 1,
  };

  const valido = await revalidarEnvelopeReenvioNotas(
    entrada
  );

  assert.equal(valido.quantidade, 1);
  assert.equal(valido.expiraEm, AGORA + TTL);
  assert.equal(valido.podeGravar, false);
  assert.equal(valido.gravacaoExecutada, false);
  assert.equal(valido.registros, undefined);
  assert.equal(valido.assinatura, undefined);
  assert.equal(reconstrucoes, 1);

  console.log("APROVADO: fluxo interno completo.");

  async function rejeitar(nome, alteracoes) {
    const anterior = reconstrucoes;

    await assert.rejects(() =>
      revalidarEnvelopeReenvioNotas({
        ...entrada,
        ...alteracoes,
      })
    );

    assert.equal(
      reconstrucoes,
      anterior,
      "Nao deveria reconstruir lote invalido."
    );

    console.log("APROVADO:", nome);
  }

  await rejeitar("envelope expirado", {
    agoraMs: AGORA + TTL,
  });

  await rejeitar("envelope emitido no futuro", {
    agoraMs: AGORA - 1,
  });

  await rejeitar("usuario diferente", {
    usuarioId: OUTRO,
  });

  await rejeitar("chave diferente", {
    chave: Buffer.alloc(32, 0x52),
  });

  await rejeitar("envelope ausente", {
    envelope: null,
  });

  const [payload, assinatura] = envelope.split(".");

  await rejeitar("assinatura adulterada", {
    envelope:
      payload + "." +
      (assinatura[0] === "0" ? "1" : "0") +
      assinatura.slice(1),
  });

  const arquivoAlterado = Buffer.from(ARQUIVO);
  arquivoAlterado[arquivoAlterado.length - 1] ^= 1;

  await rejeitar("arquivo alterado", {
    buffer: arquivoAlterado,
  });

  const anteriores = reconstrucoes;

  await assert.rejects(() =>
    revalidarEnvelopeReenvioNotas({
      ...entrada,
      reconstruir: async () => {
        reconstrucoes++;
        const adulterado = lote();
        adulterado.registros[0].nota = 99;
        return adulterado;
      },
    })
  );

  assert.equal(reconstrucoes, anteriores + 1);

  console.log("APROVADO: registros adulterados.");

  // A mesma preparacao pode ser validada novamente.
  // Consumo unico ainda depende de estado confiavel.
  const repetido = await revalidarEnvelopeReenvioNotas(
    entrada
  );

  assert.equal(repetido.podeGravar, false);

  console.log(
    "LIMITACAO: envelope valido ainda reutilizavel."
  );

  console.log("INTEGRACAO TEMPORAL APROVADA.");
  console.log("SEM RPC OU GRAVACAO.");
}

executar().catch(erro => {
  console.error("FALHA INTEGRACAO:", erro);
  process.exitCode = 1;
});
