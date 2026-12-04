"use strict";

const {
  conectarPostgresqlPiloto,
} = require("./conectar-postgresql-piloto.cjs");

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PAPEIS = Object.freeze({
  preparacao: "excelencia_notas_preparador_piloto",
  confirmacao: "excelencia_notas_confirmador_piloto",
});

function erroIndeterminado(finalidade) {
  const erro = new Error(
    "Resultado transacional indeterminado."
  );

  erro.code = finalidade === "confirmacao"
    ? "CONFIRMACAO_INDETERMINADA"
    : "PREPARACAO_INDETERMINADA";

  return erro;
}

async function executarTransacaoPiloto({
  env = process.env,
  finalidade,
  usuarioId,
  executar,
  conectar = conectarPostgresqlPiloto,
}) {

  if (
    typeof finalidade !== "string" ||
    !Object.hasOwn(PAPEIS, finalidade) ||
    typeof usuarioId !== "string" ||
    !UUID.test(usuarioId) ||
    typeof executar !== "function" ||
    typeof conectar !== "function"
  ) {
    throw new Error("Transacao piloto invalida.");
  }

  const conexao = await conectar({
    env,
    finalidade,
  });

  let transacao = false;
  let commitIniciado = false;

  try {

    if (
      conexao.identidade?.identidadeVerificada !== true ||
      conexao.identidade?.tls !== true ||
      conexao.identidade?.banco !== "excelencia5_piloto" ||
      conexao.identidade?.papel !== PAPEIS[finalidade] ||
      conexao.finalidade !== finalidade
    ) {
      throw new Error("Identidade piloto inconsistente.");
    }

    const cliente = conexao.cliente;

    const inicio = await cliente.query("BEGIN");

    if (inicio.command !== "BEGIN") {
      throw new Error("Inicio transacional inconsistente.");
    }

    transacao = true;

    await cliente.query(
      "SET LOCAL ROLE " + PAPEIS[finalidade]
    );

    const identidade = await cliente.query(
      `SELECT
         current_user::text AS papel,
         session_user::text AS login`
    );

    if (
      identidade.rows?.length !== 1 ||
      identidade.rows[0].papel !== PAPEIS[finalidade] ||
      identidade.rows[0].login !== conexao.identidade.login
    ) {
      throw new Error("Papel transacional inconsistente.");
    }

    const sessao = await cliente.query(
      "SELECT pg_catalog.set_config($1, $2, true) AS usuario",
      [
        "request.jwt.claim.sub",
        usuarioId.toLowerCase(),
      ]
    );

    if (
      sessao.rows?.length !== 1 ||
      sessao.rows[0].usuario !== usuarioId.toLowerCase()
    ) {
      throw new Error("Identidade do usuario inconsistente.");
    }

    const resultado = await executar(cliente);

    commitIniciado = true;

    const commit = await cliente.query("COMMIT");

    if (commit.command !== "COMMIT") {
      throw erroIndeterminado(finalidade);
    }

    transacao = false;

    return resultado;

  } catch (erro) {

    if (commitIniciado) {
      throw erroIndeterminado(finalidade);
    }

    if (transacao) {
      try {
        await conexao.cliente.query("ROLLBACK");
      } catch {
        // A conexao sera descartada.
      }
    }

    throw erro;

  } finally {

    try {
      await conexao.encerrar();
    } catch {
      console.warn(
        "Falha no encerramento da conexao piloto."
      );
    }
  }
}

module.exports = {
  executarTransacaoPiloto,
};
