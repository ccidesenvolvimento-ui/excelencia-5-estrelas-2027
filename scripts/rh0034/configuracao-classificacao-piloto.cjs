"use strict";

const HEX64 = /^[a-f0-9]{64}$/;

function obterChaveClassificacaoPiloto(
  env = process.env
) {

  if (
    !env ||
    env.EXCELENCIA_NOTAS_AMBIENTE !== "piloto" ||
    env.EXCELENCIA_NOTAS_PILOTO_ENABLED !== "true" ||
    env.EXCELENCIA_AUTH_GUARD_ENABLED !== "true" ||
    env.EXCELENCIA_RH0034_HTTP_PILOTO_ENABLED !== "true" ||
    env.EXCELENCIA_RH0034_CLASSIFICACAO_PREVIA_ENABLED !== "true" ||
    env.EXCELENCIA_RH0034_CLASSIFICACAO_VINCULO_LAB !== "true" ||
    env.EXCELENCIA_RH0034_CONFIRMACAO_ENABLED !== "false" ||
    env.NEXT_PUBLIC_DEPLOY_TARGET === "github-pages" ||
    env.CI ||
    env.GITHUB_ACTIONS ||
    env.GITHUB_RUN_ID ||
    env.EXCELENCIA_NOTAS_TESTE_FICTICIO ||
    env.SUPABASE_URL ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    env.SUPABASE_PROJECT_REF ||
    env.DATABASE_URL ||
    env.NODE_TLS_REJECT_UNAUTHORIZED === "0"
  ) {

    throw new Error(
      "Ambiente de classificacao nao autorizado."
    );

  }

  const chave =
    env.EXCELENCIA_RH0034_CLASSIFICACAO_CHAVE;

  if (
    typeof chave !== "string" ||
    !HEX64.test(chave) ||
    /^([a-f0-9])\1{63}$/.test(chave)
  ) {

    throw new Error(
      "Chave de classificacao invalida."
    );

  }

  for (
    const [nome, valor]
    of Object.entries(env)
  ) {

    if (
      nome !==
        "EXCELENCIA_RH0034_CLASSIFICACAO_CHAVE" &&
      valor === chave
    ) {

      throw new Error(
        "Chave de classificacao nao exclusiva."
      );

    }

  }

  return chave;

}

module.exports = {
  obterChaveClassificacaoPiloto
};
