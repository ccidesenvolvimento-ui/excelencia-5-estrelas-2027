"use strict";

const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");
const { createHash } = require("node:crypto");
const { writeFileSync } = require("node:fs");

async function executar() {
  assert.equal(process.env.GITHUB_ACTIONS, "true");
  assert.equal(process.env.CI, "true");

  assert.equal(
    process.env.EXCELENCIA_NOTAS_PERSISTENCIA_CI,
    "true"
  );

  const porta = Number(
    process.env.EXCELENCIA_NOTAS_HTTP_PORTA || 3195
  );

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
    "PESSOA FICTICIA 3",
    "003",
    70,
  ]);

  const buffer = Buffer.from(
    await livro.xlsx.writeBuffer()
  );

  const base = `http://127.0.0.1:${porta}`;

  const url = new URL(
    "/api/importacoes/notas/preparar",
    base
  );

  url.searchParams.set("tipo", "produtividade");

  url.searchParams.set(
    "arquivo",
    "persistencia-http-ci.xlsx"
  );

  async function enviar(papel) {
    return fetch(url, {
      method: "POST",
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",

        ...(papel
          ? {
              Cookie: `e5_teste_notas=${papel}`,
            }
          : {}),
      },
      body: buffer,
      signal: AbortSignal.timeout(20000),
    });
  }

  assert.equal(
    (await enviar(null)).status,
    401
  );

  assert.equal(
    (await enviar("sem-permissao")).status,
    403
  );

  const resposta = await enviar("responsavel");
  const dados = await resposta.json();

  assert.equal(
    resposta.status,
    200,
    JSON.stringify(dados)
  );

  assert.equal(
    dados.persistenciaConfirmada,
    true
  );

  assert.equal(dados.quantidade, 1);

  assert.match(
    dados.preparacaoId,
    /^[a-f0-9]{32}$/
  );

  assert(
    Number.isSafeInteger(dados.expiraEm)
  );

  assert(dados.expiraEm > Date.now());

  assert(
    dados.expiraEm <= Date.now() + 300000
  );

  assert.equal(
    dados.sha256,
    createHash("sha256")
      .update(buffer)
      .digest("hex")
  );

  assert.equal(dados.podeConfirmar, false);
  assert.equal(dados.gravacaoExecutada, false);

  assert.match(
    resposta.headers.get("cache-control") || "",
    /no-store/
  );

  for (const campo of [
    "assinatura",
    "usuarioId",
    "registros",
    "resumoRegistros",
    "envelope",
  ]) {
    assert.equal(
      Object.hasOwn(dados, campo),
      false
    );
  }

  const confirmacao = await fetch(
    `${base}/api/importacoes/notas/confirmar`,
    {
      method: "POST",
      headers: {
        Cookie: "e5_teste_notas=responsavel",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        preparacaoId: dados.preparacaoId,
      }),
      signal: AbortSignal.timeout(20000),
    }
  );

  assert.equal(confirmacao.status, 403);

  // Evidencia para verificacao independente no PostgreSQL.
  // Nenhuma assinatura, chave ou registro pessoal.
  const evidencia =
    process.env.EXCELENCIA_CI_PREPARACAO_EVIDENCIA;

  assert(evidencia);

  writeFileSync(
    evidencia,
    JSON.stringify({
      identificador: dados.preparacaoId,
      sha256: dados.sha256,
      expiraEm: dados.expiraEm,
    }),
    { mode: 0o600, flag: "wx" }
  );

  console.log(
    "APROVADO: API registrou preparacao no PostgreSQL."
  );

  console.log(
    "APROVADO: resposta sem vinculo ou assinatura."
  );

  console.log(
    "APROVADO: usuarios nao autorizados bloqueados."
  );

  console.log(
    "APROVADO: confirmacao HTTP permanece bloqueada."
  );
}

executar().catch(erro => {
  console.error(
    "FALHA HTTP PERSISTENCIA:",
    erro.message
  );

  process.exitCode = 1;
});
