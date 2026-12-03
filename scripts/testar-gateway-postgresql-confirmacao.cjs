"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const ExcelJS = require("exceljs");

const {
  confirmarPreparacaoPostgresql,
} = require(
  "./importacoes/gateway-postgresql-confirmacao.cjs"
);

const {
  criarVinculoPreparacaoNotas,
} = require(
  "./importacoes/vincular-preparacao-notas.cjs"
);

const usuarioId =
  "85000000-0000-4000-8000-000000000001";

const preparacaoId = "a".repeat(32);

const importacaoId =
  "85000000-0000-4000-8000-000000000099";

const chave = Buffer.alloc(32, 81);

async function executar() {

  const livro = new ExcelJS.Workbook();
  const aba = livro.addWorksheet("Modelo");

  aba.addRow(["PRODUTIVIDADE"]);

  aba.addRow([
    "MÊS|DATA",
    "SEGMENTO",
    "FILIAL",
    "NOME",
    "MATRÍCULA",
    "NOTA",
  ]);

  aba.addRow([
    "01/2027",
    "Florestal",
    "001",
    "PESSOA FICTICIA",
    "003",
    88,
  ]);

  const buffer = Buffer.from(
    await livro.xlsx.writeBuffer()
  );

  const lote = {
    tipo: "produtividade",
    arquivoNome: "confirmacao-ci.xlsx",
    sha256: createHash("sha256")
      .update(buffer)
      .digest("hex"),
    quantidade: 1,
    novasPotenciais: 1,
    somentePreparacao: true,
    prontoParaRevalidacaoTransacional: true,
    comparacaoNotasVisiveisConcluida: true,
    necessitaAutorizacaoTransacional: true,
    necessitaRevalidacaoTransacional: true,
    coberturaGlobalVerificada: false,
    podeGravar: false,
    gravacaoExecutada: false,
    registros: [
      {
        linha: 3,
        colaboradorId:
          "85000000-0000-4000-8000-000000000021",
        filialId:
          "85000000-0000-4000-8000-000000000011",
        competencia: "2027-01-01",
        segmento: "Florestal",
        nota: 88,
        fonteDirigibilidade: null,
      },
    ],
  };

  const entrada = {
    preparacaoId,
    usuarioId,
    buffer,
    lote,
    chave,
  };

  const esperado =
    criarVinculoPreparacaoNotas(entrada);

  const respostaValida = {
    preparacaoId,
    importacaoId,
    inseridos: 1,
    preparacaoConsumida: true,
    gravacaoExecutada: true,
  };

  function criarPool({
    falharRpc = false,
    falharCommit = false,
    falharRollback = false,
    resposta = respostaValida,
  } = {}) {

    const chamadas = [];
    const liberacoes = [];

    const pool = {
      async connect() {
        chamadas.push({ sql: "CONNECT" });

        return {
          async query(sql, parametros) {
            chamadas.push({
              sql,
              parametros,
            });

            if (sql === "COMMIT" && falharCommit) {
              throw new Error("Falha de conexao");
            }

            if (
              sql === "ROLLBACK" &&
              falharRollback
            ) {
              throw new Error("Falha de rollback");
            }

            if (
              sql.includes(
                "confirmar_preparacao_notas_interna"
              )
            ) {
              if (falharRpc) {
                const erro =
                  new Error("Preparacao indisponivel");

                erro.code = "42501";

                throw erro;
              }

              return {
                rows: [{ resultado: resposta }],
              };
            }

            return { rows: [] };
          },

          release(descartar) {
            liberacoes.push(descartar);
          },
        };
      },
    };

    return {
      pool,
      chamadas,
      liberacoes,
    };
  }

  // Cenario 1: ambiente nao autorizado.

  const bloqueado = criarPool();

  await assert.rejects(
    confirmarPreparacaoPostgresql({
      ...entrada,
      pool: bloqueado.pool,
    }),
    /CI descartavel/
  );

  assert.equal(bloqueado.chamadas.length, 0);

  // Os demais testes usam apenas pool simulado.
  // Nenhuma conexao PostgreSQL sera aberta.

  process.env.GITHUB_ACTIONS = "true";
  process.env.CI = "true";
  process.env.GITHUB_RUN_ID = "teste-unitario";
  process.env.EXCELENCIA_NOTAS_TESTE_FICTICIO = "1";

  // Cenario 2: confirmacao positiva.

  const positivo = criarPool();

  const resultado =
    await confirmarPreparacaoPostgresql({
      ...entrada,
      pool: positivo.pool,
    });

  assert.deepEqual(resultado, respostaValida);

  const sqls = positivo.chamadas.map(
    item => item.sql
  );

  assert.equal(sqls[0], "CONNECT");
  assert.equal(sqls[1], "BEGIN");

  assert.equal(
    sqls[2],
    "SET LOCAL ROLE excelencia_notas_confirmador_ci"
  );

  assert.deepEqual(
    positivo.chamadas[3].parametros,
    ["request.jwt.claim.sub", usuarioId]
  );

  const rpc = positivo.chamadas[4];

  assert.match(
    rpc.sql,
    /excelencia_notas_privado_ci/
  );

  assert.equal(rpc.parametros.length, 7);

  assert.equal(
    rpc.parametros[0],
    preparacaoId
  );

  assert.equal(
    rpc.parametros[4],
    esperado.sha256
  );

  assert.equal(
    rpc.parametros[5],
    esperado.resumoRegistros
  );

  assert.equal(
    rpc.parametros[6],
    esperado.assinatura
  );

  assert.equal(
    JSON.parse(rpc.parametros[2])[0].nota,
    88
  );

  assert.equal(sqls[5], "COMMIT");

  assert.deepEqual(
    positivo.liberacoes,
    [false]
  );

  // Cenario 3: arquivo divergente.

  const adulterado = criarPool();

  const outroBuffer = Buffer.concat([
    buffer,
    Buffer.from("alteracao"),
  ]);

  await assert.rejects(
    confirmarPreparacaoPostgresql({
      ...entrada,
      buffer: outroBuffer,
      pool: adulterado.pool,
    })
  );

  assert.equal(
    adulterado.chamadas.length,
    0
  );

  // Cenario 4: chave invalida.

  const chaveInvalida = criarPool();

  await assert.rejects(
    confirmarPreparacaoPostgresql({
      ...entrada,
      chave: Buffer.alloc(8),
      pool: chaveInvalida.pool,
    })
  );

  assert.equal(
    chaveInvalida.chamadas.length,
    0
  );

  // Cenario 5: rejeicao da RPC.

  const negado = criarPool({
    falharRpc: true,
  });

  await assert.rejects(
    confirmarPreparacaoPostgresql({
      ...entrada,
      pool: negado.pool,
    }),
    { code: "42501" }
  );

  assert(
    negado.chamadas.some(
      item => item.sql === "ROLLBACK"
    )
  );

  assert(
    !negado.chamadas.some(
      item => item.sql === "COMMIT"
    )
  );

  // Cenario 6: retorno inconsistente.

  const inconsistente = criarPool({
    resposta: {
      ...respostaValida,
      inseridos: 99,
    },
  });

  await assert.rejects(
    confirmarPreparacaoPostgresql({
      ...entrada,
      pool: inconsistente.pool,
    }),
    /Resultado transacional inconsistente/
  );

  assert(
    inconsistente.chamadas.some(
      item => item.sql === "ROLLBACK"
    )
  );

  // Cenario 7: falha durante COMMIT.

  const commit = criarPool({
    falharCommit: true,
  });

  await assert.rejects(
    confirmarPreparacaoPostgresql({
      ...entrada,
      pool: commit.pool,
    }),
    { code: "CONFIRMACAO_INDETERMINADA" }
  );

  assert.deepEqual(
    commit.liberacoes,
    [true]
  );

  // Cenario 8: falha durante rollback.

  const rollback = criarPool({
    falharRpc: true,
    falharRollback: true,
  });

  await assert.rejects(
    confirmarPreparacaoPostgresql({
      ...entrada,
      pool: rollback.pool,
    })
  );

  assert.deepEqual(
    rollback.liberacoes,
    [true]
  );

  console.log(
    "APROVADO: ambiente nao autorizado bloqueado."
  );

  console.log(
    "APROVADO: SHA-256, resumo e HMAC recalculados."
  );

  console.log(
    "APROVADO: sete parametros SQL vinculados."
  );

  console.log(
    "APROVADO: identidade e papel restrito."
  );

  console.log(
    "APROVADO: arquivo divergente bloqueado."
  );

  console.log(
    "APROVADO: chave invalida bloqueada."
  );

  console.log(
    "APROVADO: rollback em rejeicoes."
  );

  console.log(
    "APROVADO: resultado indeterminado tratado."
  );

  console.log(
    "APROVADO: conexoes inconsistentes descartadas."
  );

  console.log(
    "GATEWAY DE CONFIRMACAO SIMULADO APROVADO."
  );

  console.log(
    "SEM CONEXAO OU GRAVACAO EM BANCO REAL."
  );
}

// Garante ambiente inicialmente bloqueado.
// Alteracoes de ambiente limitadas ao processo Node.

for (const variavel of [
  "GITHUB_ACTIONS",
  "CI",
  "GITHUB_RUN_ID",
  "EXCELENCIA_NOTAS_TESTE_FICTICIO",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_PROJECT_REF",
  "DATABASE_URL",
]) {
  delete process.env[variavel];
}

executar().catch(erro => {
  console.error(
    "FALHA GATEWAY CONFIRMACAO:",
    erro.message
  );

  process.exitCode = 1;
});
