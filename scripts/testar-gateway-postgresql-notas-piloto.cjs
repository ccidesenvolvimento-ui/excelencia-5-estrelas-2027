"use strict";

const assert = require("node:assert/strict");

const {
  executarTransacaoPiloto,
} = require("./importacoes/transacao-postgresql-piloto.cjs");

const {
  registrarPreparacaoPiloto,
} = require("./importacoes/gateway-postgresql-notas-piloto.cjs");

const usuarioId =
  "97000000-0000-4000-8000-000000000001";

const registro = Object.freeze({
  identificador: "a".repeat(32),
  usuario_id: usuarioId,
  tipo: "produtividade",
  arquivo_nome: "ficticio.xlsx",
  sha256: "b".repeat(64),
  resumo_registros: "c".repeat(64),
  assinatura_vinculo: "d".repeat(64),
  quantidade: 1,
  criado_em: new Date().toISOString(),
  expira_em: new Date(Date.now() + 180000).toISOString(),
});

function fixture(o = {}) {
  const chamadas = [];

  const conectar = async ({ finalidade }) => {
    chamadas.push("conectar");

    const papel = finalidade === "preparacao"
      ? "excelencia_notas_preparador_piloto"
      : "excelencia_notas_confirmador_piloto";

    const login = finalidade === "preparacao"
      ? "excelencia_preparador_login_piloto"
      : "excelencia_confirmador_login_piloto";

    return {
      finalidade,
      identidade: {
        identidadeVerificada: true,
        tls: true,
        banco: "excelencia5_piloto",
        papel,
        login,
        ...o.identidade,
      },

      cliente: {
        async query(sql, parametros) {

          if (sql === "BEGIN") {
            chamadas.push("BEGIN");
            return { command: o.inicio || "BEGIN" };
          }

          if (sql.startsWith("SET LOCAL ROLE")) {
            chamadas.push("ROLE");
            assert.equal(sql, "SET LOCAL ROLE " + papel);
            return { command: "SET" };
          }

          if (sql.includes("current_user::text")) {
            chamadas.push("identidade");
            return {
              rows: [{ papel: o.papel || papel, login }],
            };
          }

          if (sql.includes("set_config")) {
            chamadas.push("usuario");
            assert.deepEqual(parametros, [
              "request.jwt.claim.sub",
              usuarioId,
            ]);
            return {
              rows: [{ usuario: o.usuario ?? usuarioId }],
            };
          }

          if (sql.includes(
            "public.registrar_preparacao_notas_interna"
          )) {
            chamadas.push("registrar");

            assert.equal(parametros.length, 1);
            assert.deepEqual(
              JSON.parse(parametros[0]), registro
            );

            if (o.falhaRegistro) {
              const erro = new Error("Registro rejeitado.");
              erro.code = "42501";
              throw erro;
            }

            return {
              rows: [{
                identificador:
                  o.identificador ?? registro.identificador,
              }],
            };
          }

          if (sql === "COMMIT") {
            chamadas.push("COMMIT");
            if (o.falhaCommit) {
              throw new Error("Falha ficticia de COMMIT.");
            }
            return { command: o.commit || "COMMIT" };
          }

          if (sql === "ROLLBACK") {
            chamadas.push("ROLLBACK");
            if (o.falhaRollback) {
              throw new Error("Rollback indisponivel.");
            }
            return { command: "ROLLBACK" };
          }

          throw new Error("Consulta inesperada.");
        },
      },

      async encerrar() {
        chamadas.push("encerrar");
        if (o.falhaEncerramento) {
          throw new Error("Encerramento indisponivel.");
        }
      },
    };
  };

  return { chamadas, conectar };
}

function registrar(f, extras = {}) {
  return registrarPreparacaoPiloto({
    env: {},
    usuarioId,
    registro,
    conectar: f.conectar,
    ...extras,
  });
}

function confirmar(f, extras = {}) {
  return executarTransacaoPiloto({
    env: {},
    finalidade: "confirmacao",
    usuarioId,
    conectar: f.conectar,
    executar: async () => ({ ficticio: true }),
    ...extras,
  });
}

let aprovados = 0;

async function teste(nome, executar) {
  await executar();
  aprovados++;
  console.log("APROVADO: " + nome);
}

async function executar() {

  await teste("Preparacao confirmada apos COMMIT", async () => {
    const f = fixture();
    const r = await registrar(f);

    assert.equal(r.identificador, registro.identificador);
    assert.deepEqual(f.chamadas, [
      "conectar", "BEGIN", "ROLE", "identidade",
      "usuario", "registrar", "COMMIT", "encerrar",
    ]);
  });

  await teste("Usuario divergente bloqueado", async () => {
    const f = fixture();

    await assert.rejects(() => registrar(f, {
      registro: {
        ...registro,
        usuario_id:
          "97000000-0000-4000-8000-000000000002",
      },
    }));

    assert.deepEqual(f.chamadas, []);
  });

  await teste("Identificador invalido bloqueado", async () => {
    const f = fixture();

    await assert.rejects(() => registrar(f, {
      registro: { ...registro, identificador: "invalido" },
    }));

    assert.deepEqual(f.chamadas, []);
  });

  await teste("TLS obrigatorio", async () => {
    const f = fixture({ identidade: { tls: false } });

    await assert.rejects(() => registrar(f));

    assert.deepEqual(f.chamadas, [
      "conectar", "encerrar",
    ]);
  });

  await teste("BEGIN inconsistente bloqueado", async () => {
    const f = fixture({ inicio: "SELECT" });

    await assert.rejects(() => registrar(f));
    assert.ok(!f.chamadas.includes("registrar"));
    assert.ok(f.chamadas.includes("encerrar"));
  });

  await teste("Papel incorreto causa rollback", async () => {
    const f = fixture({ papel: "postgres" });

    await assert.rejects(() => registrar(f));
    assert.ok(f.chamadas.includes("ROLLBACK"));
    assert.ok(!f.chamadas.includes("registrar"));
  });

  await teste("Identidade de sessao obrigatoria", async () => {
    const f = fixture({ usuario: "" });

    await assert.rejects(() => registrar(f));
    assert.ok(f.chamadas.includes("ROLLBACK"));
    assert.ok(!f.chamadas.includes("registrar"));
  });

  await teste("Rejeicao SQL preservada", async () => {
    const f = fixture({ falhaRegistro: true });

    await assert.rejects(
      () => registrar(f),
      e => e.code === "42501"
    );

    assert.ok(f.chamadas.includes("ROLLBACK"));
    assert.ok(!f.chamadas.includes("COMMIT"));
  });

  await teste("Recibo divergente causa rollback", async () => {
    const f = fixture({ identificador: "f".repeat(32) });

    await assert.rejects(() => registrar(f));
    assert.ok(f.chamadas.includes("ROLLBACK"));
    assert.ok(!f.chamadas.includes("COMMIT"));
  });

  await teste("Preparacao indeterminada", async () => {
    const f = fixture({ falhaCommit: true });

    await assert.rejects(
      () => registrar(f),
      e => e.code === "PREPARACAO_INDETERMINADA"
    );

    assert.ok(!f.chamadas.includes("ROLLBACK"));
    assert.ok(f.chamadas.includes("encerrar"));
  });

  await teste("COMMIT com retorno ROLLBACK bloqueado", async () => {
    const f = fixture({ commit: "ROLLBACK" });

    await assert.rejects(
      () => registrar(f),
      e => e.code === "PREPARACAO_INDETERMINADA"
    );
  });

  await teste("Encerramento preserva recibo", async () => {
    const f = fixture({ falhaEncerramento: true });

    const r = await registrar(f);
    assert.equal(r.identificador, registro.identificador);
  });

  await teste("Encerramento preserva indeterminacao", async () => {
    const f = fixture({
      falhaCommit: true,
      falhaEncerramento: true,
    });

    await assert.rejects(
      () => registrar(f),
      e => e.code === "PREPARACAO_INDETERMINADA"
    );
  });

  await teste("Falha de rollback encerra conexao", async () => {
    const f = fixture({
      falhaRegistro: true,
      falhaRollback: true,
    });

    await assert.rejects(
      () => registrar(f),
      e => e.code === "42501"
    );

    assert.ok(f.chamadas.includes("encerrar"));
  });

  await teste("Confirmacao usa papel independente", async () => {
    const f = fixture();

    assert.deepEqual(
      await confirmar(f),
      { ficticio: true }
    );

    assert.ok(f.chamadas.includes("COMMIT"));
  });

  await teste("Confirmacao indeterminada", async () => {
    const f = fixture({ falhaCommit: true });

    await assert.rejects(
      () => confirmar(f),
      e => e.code === "CONFIRMACAO_INDETERMINADA"
    );

    assert.ok(!f.chamadas.includes("ROLLBACK"));
  });

  await teste("Finalidade nao textual bloqueada", async () => {
    const f = fixture();

    await assert.rejects(() => confirmar(f, {
      finalidade: ["preparacao"],
    }));

    assert.deepEqual(f.chamadas, []);
  });

  assert.equal(aprovados, 17);

  console.log("17 TESTES TRANSACIONAIS APROVADOS.");
  console.log("SEM CONEXAO OU GRAVACAO REAL.");
}

executar().catch(erro => {
  console.error(erro);
  process.exitCode = 1;
});
