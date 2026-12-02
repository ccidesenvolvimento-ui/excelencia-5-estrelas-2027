"use strict";

const assert = require("node:assert/strict");

const {
  registrarPreparacaoPostgresql,
} = require(
  "./importacoes/gateway-postgresql-preparacoes.cjs"
);

async function testar(falhar) {
  const comandos = [];
  let liberado = false;

  const cliente = {
    async query(sql, parametros) {
      comandos.push({ sql, parametros });

      if (falhar && sql.includes("SELECT")) {
        throw new Error("Falha simulada no PostgreSQL");
      }

      if (sql.includes("SELECT")) {
        return {
          rows: [{
            identificador: "a".repeat(32),
          }],
        };
      }

      return { rows: [] };
    },

    release() {
      liberado = true;
    },
  };

  const pool = {
    async connect() {
      return cliente;
    },
  };

  const registro = {
    identificador: "a".repeat(32),
    usuario_id:
      "82000000-0000-4000-8000-000000000001",
    tipo: "produtividade",
  };

  if (falhar) {
    await assert.rejects(
      registrarPreparacaoPostgresql({
        pool,
        registro,
      }),
      /Falha simulada/
    );

    assert(
      comandos.some(x => x.sql === "ROLLBACK")
    );

    assert(
      !comandos.some(x => x.sql === "COMMIT")
    );
  } else {
    const resultado =
      await registrarPreparacaoPostgresql({
        pool,
        registro,
      });

    assert.equal(
      resultado.identificador,
      registro.identificador
    );

    assert(
      comandos.some(x => x.sql === "COMMIT")
    );

    assert(
      comandos.some(x =>
        x.sql.includes("$1::jsonb") &&
        x.parametros?.length === 1
      )
    );

    assert(
      comandos.some(x =>
        x.sql ===
        "SET LOCAL ROLE excelencia_notas_preparador_ci"
      )
    );
  }

  assert.equal(liberado, true);
}

async function testarFalhaRollback() {
  let descartada = false;

  const cliente = {
    async query(sql) {
      if (sql.includes("SELECT")) {
        throw new Error("Falha original");
      }

      if (sql === "ROLLBACK") {
        throw new Error("Falha no rollback");
      }

      return { rows: [] };
    },

    release(destruir) {
      descartada = destruir === true;
    },
  };

  await assert.rejects(
    registrarPreparacaoPostgresql({
      pool: {
        async connect() {
          return cliente;
        },
      },
      registro: {
        identificador: "a".repeat(32),
      },
    }),
    /Falha original/
  );

  assert.equal(descartada, true);

  console.log(
    "APROVADO: conexao descartada apos falha de rollback."
  );
}

(async () => {
  await testar(false);
  await testar(true);
  await testarFalhaRollback();

  console.log(
    "APROVADO: consulta SQL parametrizada."
  );
  console.log(
    "APROVADO: transacao e rollback."
  );
  console.log(
    "APROVADO: conexao liberada."
  );
  console.log(
    "SEM ACESSO A BANCO REAL."
  );
})().catch(erro => {
  console.error(erro);
  process.exitCode = 1;
});
