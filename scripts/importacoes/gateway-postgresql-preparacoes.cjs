"use strict";

// Somente para codigo confiavel do servidor.
// Nao recebe credenciais do navegador.
// Nao habilita confirmacao de notas.

const PAPEL_CI = "excelencia_notas_preparador_ci";

async function registrarPreparacaoPostgresql({
  pool,
  registro,
  papel = PAPEL_CI,
}) {
  if (
    !pool ||
    typeof pool.connect !== "function" ||
    !registro ||
    typeof registro !== "object" ||
    Array.isArray(registro) ||
    papel !== PAPEL_CI
  ) {
    throw new Error("Gateway de preparacao invalido.");
  }

  const cliente = await pool.connect();
  let transacao = false;
  let descartarConexao = false;

  try {
    await cliente.query("BEGIN");
    transacao = true;

    await cliente.query(
      "SET LOCAL ROLE excelencia_notas_preparador_ci"
    );

    const resultado = await cliente.query(
      `SELECT
         public.registrar_preparacao_notas_interna(
           $1::jsonb
         ) AS identificador`,
      [JSON.stringify(registro)]
    );

    if (
      resultado.rows?.length !== 1 ||
      resultado.rows[0]?.identificador !==
        registro.identificador
    ) {
      throw new Error(
        "Persistencia PostgreSQL nao confirmada."
      );
    }

    await cliente.query("COMMIT");
    transacao = false;

    return {
      identificador: registro.identificador,
    };
  } catch (erro) {
    if (transacao) {
      try {
        await cliente.query("ROLLBACK");
      } catch {
        // Conexao com estado transacional desconhecido
        // nao pode voltar ao pool.
        descartarConexao = true;
      }
    }

    throw erro;
  } finally {
    cliente.release(descartarConexao);
  }
}

module.exports = {
  registrarPreparacaoPostgresql,
};
