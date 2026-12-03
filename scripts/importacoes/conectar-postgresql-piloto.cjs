"use strict";

const {
  exigirConfiguracaoPiloto,
} = require(
  "./configuracao-postgresql-piloto.cjs"
);

const {
  verificarConexaoPostgresqlPiloto,
} = require(
  "./verificar-conexao-postgresql-piloto.cjs"
);

// Modulo interno do servidor.
// Nenhuma rota HTTP utiliza este modulo nesta etapa.
// Nenhuma operacao de escrita e executada.

async function conectarPostgresqlPiloto({
  env = process.env,
  finalidade,
  criarPool = config => {
    const { Pool } = require("pg");

    return new Pool(config);
  },
} = {}) {

  const configuracao =
    exigirConfiguracaoPiloto(
      env,
      finalidade
    );

  let pool;
  let cliente;
  let encerrado = false;

  try {

    pool = criarPool(configuracao);

    if (
      !pool ||
      typeof pool.connect !== "function" ||
      typeof pool.end !== "function"
    ) {
      throw new Error("Pool invalido.");
    }

    cliente = await pool.connect();

    if (
      !cliente ||
      typeof cliente.query !== "function" ||
      typeof cliente.release !== "function"
    ) {
      throw new Error("Cliente invalido.");
    }

    const identidade =
      await verificarConexaoPostgresqlPiloto({
        cliente,
        finalidade,
      });

    if (
      identidade.identidadeVerificada !== true ||
      identidade.gravacaoExecutada !== false ||
      identidade.tls !== true
    ) {
      throw new Error("Identidade invalida.");
    }

    async function encerrar() {

      if (encerrado) return;

      encerrado = true;

      let falha = false;

      try {
        // Descartar a conexao, sem reutilizar
        // estado de sessao ou transacao.
        cliente.release(true);
      } catch {
        falha = true;
      }

      try {
        await pool.end();
      } catch {
        falha = true;
      }

      if (falha) {
        throw new Error(
          "Encerramento PostgreSQL piloto indisponivel."
        );
      }
    }

    return Object.freeze({
      cliente,
      identidade,
      finalidade,
      encerrar,
    });

  } catch {

    if (
      cliente &&
      typeof cliente.release === "function"
    ) {
      try {
        cliente.release(true);
      } catch {
        // Nao expor detalhes internos.
      }
    }

    if (
      pool &&
      typeof pool.end === "function"
    ) {
      try {
        await pool.end();
      } catch {
        // Nao expor detalhes internos.
      }
    }

    throw new Error(
      "Conexao PostgreSQL piloto indisponivel."
    );
  }
}

module.exports = {
  conectarPostgresqlPiloto,
};
