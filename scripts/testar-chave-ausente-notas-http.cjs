"use strict";

const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");

const PORTA = Number(
  process.env.EXCELENCIA_NOTAS_HTTP_PORTA || 3198
);

const MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function executar() {
  assert.equal(process.env.CI, "true");
  assert.equal(
    process.env.EXCELENCIA_NOTAS_TESTE_FICTICIO,
    "1"
  );

  assert.equal(
    process.env.EXCELENCIA_NOTAS_HMAC_KEY_HEX,
    undefined
  );

  const livro = new ExcelJS.Workbook();
  const aba = livro.addWorksheet("Modelo");

  aba.addRow(["PRODUTIVIDADE"]);
  aba.addRow([
    "MÊS|DATA", "SEGMENTO", "FILIAL",
    "NOME", "MATRÍCULA", "NOTA",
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

  const url =
    `http://127.0.0.1:${PORTA}` +
    "/api/importacoes/notas/preparar" +
    "?tipo=produtividade&arquivo=produtividade.xlsx";

  const resposta = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": MIME,
      Cookie: "e5_teste_notas=responsavel",
    },
    body: buffer,
    signal: AbortSignal.timeout(20000),
  });

  const dados = await resposta.json();

  assert.equal(resposta.status, 503);
  assert.equal(
    dados.erro,
    "Integridade da preparacao indisponivel."
  );
  assert.equal(dados.podeConfirmar, false);
  assert.equal(dados.gravacaoExecutada, false);

  assert.match(
    resposta.headers.get("cache-control") ?? "",
    /no-store/
  );

  assert.equal(
    JSON.stringify(dados).includes("PESSOA FICTICIA"),
    false
  );

  console.log("APROVADO: chave HMAC ausente bloqueada.");
  console.log("APROVADO: nenhuma assinatura exposta.");
  console.log("APROVADO: nenhuma gravacao realizada.");
}

executar().catch(erro => {
  console.error("FALHA TESTE HMAC AUSENTE:", erro);
  process.exitCode = 1;
});
