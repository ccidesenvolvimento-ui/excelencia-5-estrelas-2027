"use strict";

// Exclusivamente para codigo confiavel do servidor.
// Homologacao tecnica, sem autorizacao de persistencia.
// O contexto deve vir da autenticacao do servidor.

const {
  processarXlsxRh0034
} = require("./processar-xlsx.cjs");

const {
  emitirComprovanteRh0034,
  verificarComprovanteRh0034
} = require("./vinculo-preparacao-piloto.cjs");

const {
  prepararParametros,
  homologarConfirmacaoRh0034
} = require("./gateway-confirmacao-piloto.cjs");

const LIMITE_BYTES = 15 * 1024 * 1024;

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function exigirContexto(contexto) {

  if (
    !contexto ||
    contexto.administrador !== true ||
    typeof contexto.usuarioId !== "string" ||
    !UUID.test(contexto.usuarioId) ||
    !Array.isArray(contexto.permissoes) ||
    !contexto.permissoes.includes("RH0034:Visualizar") ||
    !Array.isArray(contexto.filiais) ||
    contexto.filiais.length === 0 ||
    !contexto.filiais.every(
      id => typeof id === "string" && UUID.test(id)
    )
  ) {

    throw new Error(
      "Contexto RH0034 nao autorizado."
    );

  }

  return {
    usuarioId: contexto.usuarioId,
    filiais: [...contexto.filiais]
  };

}

async function reconstruir({
  contexto,
  buffer
}) {

  const identidade = exigirContexto(contexto);

  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length < 4 ||
    buffer.length > LIMITE_BYTES ||
    buffer.subarray(0, 4).toString("hex") !==
      "504b0304"
  ) {

    throw new Error(
      "Arquivo RH0034 invalido."
    );

  }

  // Copiar os bytes antes de qualquer await.

  const arquivo = Buffer.from(buffer);

  let resultado;

  try {

    resultado =
      await processarXlsxRh0034(arquivo);

  } catch {

    throw new Error(
      "Estrutura RH0034 invalida."
    );

  }

  if (
    !resultado ||
    resultado.linhasComErro !== 0 ||
    resultado.colaboradoresComDivergencia !== 0 ||
    !Number.isSafeInteger(resultado.linhasValidas) ||
    resultado.linhasValidas <= 0 ||
    !Array.isArray(resultado.registros) ||
    resultado.registros.length !==
      resultado.linhasValidas
  ) {

    throw new Error(
      "Registros RH0034 invalidos ou divergentes."
    );

  }

  const parametros = prepararParametros({

    usuarioId: identidade.usuarioId,

    buffer: arquivo,

    registros: resultado.registros

  });

  return {

    usuarioId: identidade.usuarioId,

    filiais: identidade.filiais,

    buffer: arquivo,

    registros: parametros.registros

  };

}

async function emitirVinculoXlsxRh0034({
  contexto,
  buffer,
  chave
} = {}) {

  const reconstruido = await reconstruir({
    contexto,
    buffer
  });

  return emitirComprovanteRh0034({

    ...reconstruido,

    chave

  });

}

async function revalidarInternamente({
  contexto,
  buffer,
  chave,
  comprovante
}) {

  const reconstruido = await reconstruir({
    contexto,
    buffer
  });

  const vinculo = verificarComprovanteRh0034({

    ...reconstruido,

    chave,
    comprovante

  });

  return {
    reconstruido,
    vinculo
  };

}

async function verificarVinculoXlsxRh0034(
  entrada = {}
) {

  const { vinculo } =
    await revalidarInternamente(entrada);

  return vinculo;

}

async function homologarReenvioXlsxRh0034({
  contexto,
  buffer,
  chave,
  comprovante,
  env = process.env
} = {}) {

  const {
    reconstruido,
    vinculo
  } = await revalidarInternamente({

    contexto,
    buffer,
    chave,
    comprovante

  });

  const resposta =
    await homologarConfirmacaoRh0034({

      env,

      usuarioId: reconstruido.usuarioId,

      buffer: reconstruido.buffer,

      registros: reconstruido.registros

    });

  if (
    resposta.rollbackConfirmado !== true ||
    resposta.gravacaoExecutada !== false ||
    resposta.podeConfirmar !== false
  ) {

    throw new Error(
      "Resultado de homologacao inconsistente."
    );

  }

  return Object.freeze({

    ...resposta,

    vinculoVerificado: true,

    preparacaoId: vinculo.preparacaoId,

    arquivoSha256: vinculo.arquivoSha256,

    quantidade: vinculo.quantidade

  });

}

module.exports = {

  emitirVinculoXlsxRh0034,

  verificarVinculoXlsxRh0034,

  homologarReenvioXlsxRh0034

};
