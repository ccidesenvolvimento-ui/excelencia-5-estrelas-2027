"use strict";

// Exclusivamente para codigo confiavel do servidor.
// O usuarioId deve vir da sessao verificada.
// O lote deve ser reconstruido pelo servidor.
// Nunca aceitar registros, hashes ou HMAC do navegador.
// Integracao candidata: somente CI descartavel.

const {
  criarVinculoPreparacaoNotas,
} = require("./vincular-preparacao-notas.cjs");

const {
  prepararConfirmacaoNotas,
} = require("./preparar-confirmacao-notas.cjs");

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const IDENTIFICADOR = /^[a-f0-9]{32}$/;

function validarAmbiente() {
  if (
    process.env.GITHUB_ACTIONS !== "true" ||
    process.env.CI !== "true" ||
    !process.env.GITHUB_RUN_ID ||
    process.env.EXCELENCIA_NOTAS_TESTE_FICTICIO !== "1" ||
    process.env.SUPABASE_URL ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_PROJECT_REF ||
    process.env.DATABASE_URL
  ) {
    throw new Error(
      "Confirmacao restrita ao CI descartavel."
    );
  }
}

async function confirmarPreparacaoPostgresql({
  pool,
  preparacaoId,
  usuarioId,
  buffer,
  lote,
  chave,
}) {
  validarAmbiente();

  if (
    !pool ||
    typeof pool.connect !== "function" ||
    typeof preparacaoId !== "string" ||
    !IDENTIFICADOR.test(preparacaoId) ||
    typeof usuarioId !== "string" ||
    !UUID.test(usuarioId)
  ) {
    throw new Error("Confirmacao invalida.");
  }

  // Recalcula todos os dados de integridade
  // a partir do XLSX e do lote reconstruido.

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
    throw new Error(
      "Registros para confirmacao inconsistentes."
    );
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

  const cliente = await pool.connect();

  let transacao = false;
  let commitIniciado = false;
  let descartarConexao = false;

  try {
    await cliente.query("BEGIN");

    transacao = true;

    await cliente.query(
      "SET LOCAL ROLE excelencia_notas_confirmador_ci"
    );

    await cliente.query(
      "SELECT pg_catalog.set_config($1, $2, true)",
      [
        "request.jwt.claim.sub",
        usuarioId.toLowerCase(),
      ]
    );

    const resposta = await cliente.query(
      `SELECT
        excelencia_notas_privado_ci.confirmar_preparacao_notas_interna(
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

    const resultado =
      resposta.rows?.[0]?.resultado;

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
        "Resultado transacional inconsistente."
      );
    }

    commitIniciado = true;

    await cliente.query("COMMIT");

    transacao = false;

    return {
      preparacaoId,
      importacaoId: resultado.importacaoId,
      inseridos: resultado.inseridos,
      preparacaoConsumida: true,
      gravacaoExecutada: true,
    };

  } catch (erro) {

    // Se houver falha durante COMMIT, nao afirmar
    // que a operacao foi revertida.
    // O resultado pode ser indeterminado.

    if (commitIniciado) {
      descartarConexao = true;

      const falha = new Error(
        "Resultado da confirmacao indeterminado."
      );

      falha.code = "CONFIRMACAO_INDETERMINADA";

      throw falha;
    }

    if (transacao) {
      try {
        await cliente.query("ROLLBACK");
      } catch {
        descartarConexao = true;
      }
    } else {
      descartarConexao = true;
    }

    throw erro;

  } finally {
    cliente.release(descartarConexao);
  }
}

module.exports = {
  confirmarPreparacaoPostgresql,
};
