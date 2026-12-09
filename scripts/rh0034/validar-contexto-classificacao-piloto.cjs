"use strict";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function validarContextoClassificacao({
  contextoVerificado,
  usuarioId,
  parametros,
  finalidade,
  agora = Date.now()
} = {}) {

  if (
    !contextoVerificado ||
    typeof contextoVerificado !== "object" ||
    Array.isArray(contextoVerificado) ||
    typeof usuarioId !== "string" ||
    !UUID.test(usuarioId) ||
    contextoVerificado.usuarioId !== usuarioId ||
    typeof contextoVerificado.filialId !== "string" ||
    !UUID.test(contextoVerificado.filialId) ||
    !parametros ||
    contextoVerificado.colaboradorId !==
      parametros.colaboradorId ||
    contextoVerificado.operacaoId !==
      parametros.operacaoId ||
    ![
      "confirmacao",
      "recuperacao"
    ].includes(finalidade) ||
    contextoVerificado.finalidade !== finalidade ||
    !Number.isSafeInteger(agora)
  ) {

    throw new Error(
      "Contexto de classificacao nao autorizado."
    );

  }

  if (
    finalidade === "confirmacao" &&
    (
      !Number.isSafeInteger(
        contextoVerificado.expiraEm
      ) ||
      contextoVerificado.expiraEm <= agora
    )
  ) {

    throw new Error(
      "Comprovante de classificacao expirado."
    );

  }

  return Object.freeze({

    usuarioId,

    filialId:
      contextoVerificado.filialId,

    colaboradorId:
      parametros.colaboradorId,

    operacaoId:
      parametros.operacaoId,

    finalidade

  });

}

module.exports = {
  validarContextoClassificacao
};
