"use strict";

const {
  executarTransacaoPiloto,
} = require("./transacao-postgresql-piloto.cjs");

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const IDENTIFICADOR = /^[a-f0-9]{32}$/;

function validarReciboConciliacao(preparacaoId, r) {

  const falha = () => {
    throw new Error("Resultado de conciliacao inconsistente.");
  };

  if (
    typeof preparacaoId !== "string" ||
    !IDENTIFICADOR.test(preparacaoId) ||
    !r ||
    typeof r !== "object" ||
    Array.isArray(r) ||
    r.preparacaoId !== preparacaoId
  ) {
    falha();
  }

  if (r.estado === "confirmada") {

    if (
      typeof r.importacaoId !== "string" ||
      !UUID.test(r.importacaoId) ||
      !Number.isSafeInteger(r.inseridos) ||
      r.inseridos < 1 ||
      r.inseridos > 10000 ||
      r.preparacaoConsumida !== true ||
      r.gravacaoExecutada !== true ||
      r.resultadoDefinitivo !== true
    ) {
      falha();
    }

    return Object.freeze({
      preparacaoId,
      estado: "confirmada",
      importacaoId: r.importacaoId,
      inseridos: r.inseridos,
      preparacaoConsumida: true,
      gravacaoExecutada: true,
      resultadoDefinitivo: true,
      necessitaConciliacao: false,
      permiteReenvio: false,
    });
  }

  if (
    ![
      "pendente",
      "expirada_sem_consumo_visivel",
    ].includes(r.estado) ||
    r.resultadoDefinitivo !== false ||
    r.necessitaConciliacao !== true ||
    Object.hasOwn(r, "importacaoId") ||
    Object.hasOwn(r, "gravacaoExecutada") ||
    Object.hasOwn(r, "preparacaoConsumida") ||
    Object.hasOwn(r, "inseridos")
  ) {
    falha();
  }

  return Object.freeze({
    preparacaoId,
    estado: r.estado,
    resultadoDefinitivo: false,
    necessitaConciliacao: true,
    permiteReenvio: false,
  });
}

// Exclusivamente para codigo confiavel do servidor.
// usuarioId deve vir de uma sessao verificada.

async function consultarConfirmacaoPiloto({
  env = process.env,
  preparacaoId,
  usuarioId,
  conectar,
}) {

  if (
    typeof preparacaoId !== "string" ||
    !IDENTIFICADOR.test(preparacaoId) ||
    typeof usuarioId !== "string" ||
    !UUID.test(usuarioId)
  ) {
    throw new Error("Consulta de confirmacao invalida.");
  }

  return executarTransacaoPiloto({
    env,
    finalidade: "confirmacao",
    usuarioId,
    conectar,

    async executar(cliente) {

      await cliente.query(
        "SET TRANSACTION READ ONLY"
      );

      const resposta = await cliente.query(
        `SELECT
          excelencia_notas_privado_piloto.consultar_confirmacao_notas_interna(
            $1::text
          ) AS resultado`,
        [preparacaoId]
      );

      if (resposta.rows?.length !== 1) {
        throw new Error("Consulta indisponivel.");
      }

      return validarReciboConciliacao(
        preparacaoId,
        resposta.rows[0].resultado
      );
    },
  });
}

module.exports = {
  consultarConfirmacaoPiloto,
  validarReciboConciliacao,
};
