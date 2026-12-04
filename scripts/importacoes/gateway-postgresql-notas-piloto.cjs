"use strict";

const {
  executarTransacaoPiloto,
} = require("./transacao-postgresql-piloto.cjs");

const {
  criarVinculoPreparacaoNotas,
} = require("./vincular-preparacao-notas.cjs");

const {
  prepararConfirmacaoNotas,
} = require("./preparar-confirmacao-notas.cjs");

const {
  criarEnvelopeTemporalNotas,
} = require("./envelope-temporal-notas.cjs");

const {
  persistirEnvelopePreparacaoNotas,
} = require("./persistir-envelope-preparacao-notas.cjs");

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const IDENTIFICADOR = /^[a-f0-9]{32}$/;

// Exclusivamente para codigo confiavel do servidor.
// Identidade, vinculo e chave nunca vem do navegador.

async function registrarPreparacaoPiloto({
  env = process.env,
  usuarioId,
  registro,
  conectar,
}) {

  if (
    typeof usuarioId !== "string" ||
    !UUID.test(usuarioId) ||
    !registro ||
    typeof registro !== "object" ||
    Array.isArray(registro) ||
    typeof registro.identificador !== "string" ||
    !IDENTIFICADOR.test(registro.identificador) ||
    typeof registro.usuario_id !== "string" ||
    registro.usuario_id.toLowerCase() !==
      usuarioId.toLowerCase()
  ) {
    throw new Error("Registro de preparacao invalido.");
  }

  const identificador = registro.identificador;
  const json = JSON.stringify(registro);

  return executarTransacaoPiloto({
    env,
    finalidade: "preparacao",
    usuarioId,
    conectar,

    async executar(cliente) {

      const resposta = await cliente.query(
        `SELECT
          public.registrar_preparacao_notas_interna(
            $1::jsonb
          ) AS identificador`,
        [json]
      );

      if (
        resposta.rows?.length !== 1 ||
        resposta.rows[0]?.identificador !== identificador
      ) {
        throw new Error("Preparacao nao confirmada.");
      }

      return { identificador };
    },
  });
}

async function persistirPreparacaoPiloto({
  env = process.env,
  vinculo,
  usuarioId,
  chave,
  conectar,
}) {

  const envelope = criarEnvelopeTemporalNotas({
    vinculoConfiavel: vinculo,
    chave,
  });

  return persistirEnvelopePreparacaoNotas({
    envelope,
    usuarioId,
    chave,

    inserir: registro =>
      registrarPreparacaoPiloto({
        env,
        usuarioId,
        registro,
        conectar,
      }),
  });
}

async function confirmarNotasPiloto({
  env = process.env,
  preparacaoId,
  usuarioId,
  buffer,
  lote,
  chave,
  conectar,
}) {

  if (
    typeof preparacaoId !== "string" ||
    !IDENTIFICADOR.test(preparacaoId) ||
    typeof usuarioId !== "string" ||
    !UUID.test(usuarioId)
  ) {
    throw new Error("Confirmacao piloto invalida.");
  }

  const vinculo = criarVinculoPreparacaoNotas({
    usuarioId,
    buffer,
    lote,
    chave,
  });

  const preparado = prepararConfirmacaoNotas(
    lote.tipo,
    lote.registros,
    lote.arquivoNome,
    vinculo.sha256
  );

  if (
    preparado.quantidade !== vinculo.quantidade ||
    preparado.gravacaoExecutada !== false ||
    preparado.prontoParaRevalidacaoTransacional !== true ||
    preparado.coberturaGlobalVerificada !== false
  ) {
    throw new Error("Lote transacional inconsistente.");
  }

  const parametros = [
    preparacaoId,
    vinculo.tipo,
    JSON.stringify(preparado.registros),
    vinculo.arquivoNome,
    vinculo.sha256,
    vinculo.resumoRegistros,
    vinculo.assinatura,
  ];

  return executarTransacaoPiloto({
    env,
    finalidade: "confirmacao",
    usuarioId,
    conectar,

    async executar(cliente) {

      const resposta = await cliente.query(
        `SELECT
          excelencia_notas_privado_piloto.confirmar_preparacao_notas_interna(
              $1::text,
              $2::text,
              $3::jsonb,
              $4::text,
              $5::text,
              $6::text,
              $7::text
            ) AS resultado`,
        parametros
      );

      const resultado = resposta.rows?.[0]?.resultado;

      if (
        resposta.rows?.length !== 1 ||
        !resultado ||
        resultado.preparacaoId !== preparacaoId ||
        typeof resultado.importacaoId !== "string" ||
        !UUID.test(resultado.importacaoId) ||
        resultado.inseridos !== vinculo.quantidade ||
        resultado.preparacaoConsumida !== true ||
        resultado.gravacaoExecutada !== true
      ) {
        throw new Error(
          "Recibo transacional inconsistente."
        );
      }

      return {
        preparacaoId,
        importacaoId: resultado.importacaoId,
        inseridos: resultado.inseridos,
        preparacaoConsumida: true,
        gravacaoExecutada: true,
      };
    },
  });
}

module.exports = {
  registrarPreparacaoPiloto,
  persistirPreparacaoPiloto,
  confirmarNotasPiloto,
};
