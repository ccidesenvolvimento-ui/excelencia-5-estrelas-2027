"use strict";

const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");
const { CABECALHOS } = require("./rh0034/mapear-cabecalho.cjs");

const PORTA = Number(
  process.env.EXCELENCIA_RH0034_HTTP_PORTA || 3196
);

const URL =
  `http://127.0.0.1:${PORTA}/api/rh0034/confirmar`;

const XLSX =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function planilha(chapas) {
  const workbook = new ExcelJS.Workbook();
  const aba = workbook.addWorksheet("RH0034");

  aba.addRow(Object.values(CABECALHOS));

  for (const chapa of chapas) {
    const pessoa = {
      coligada: "01",
      filial: "001",
      chapa,
      colaborador: "PESSOA FICTICIA",
      dataAdmissao: 45222,
      situacao: "ATIVO",
      funcao: "Motorista de Truck",
      cargo: "MOTORISTA",
      secao: "OPERACAO TESTE",
      gestor: "GESTOR FICTICIO",
    };

    aba.addRow(
      Object.keys(CABECALHOS).map(
        chave => pessoa[chave] ?? null
      )
    );
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

async function enviar(papel, arquivo, tipo = XLSX) {
  const resposta = await fetch(URL, {
    method: "POST",
    headers: {
      "Content-Type": tipo,
      ...(papel
        ? { Cookie: `e5_teste_rh0034=${papel}` }
        : {}),
    },
    body: arquivo,
    signal: AbortSignal.timeout(15000),
  });

  return {
    status: resposta.status,
    corpo: await resposta.json(),
    cache: resposta.headers.get("cache-control"),
  };
}

async function executar() {
  assert.equal(process.env.CI, "true");
  assert.equal(
    process.env.EXCELENCIA_RH0034_TESTE_FICTICIO,
    "1"
  );
  assert.equal(
    process.env.EXCELENCIA_RH0034_CONFIRMACAO_ENABLED,
    "true"
  );

  const arquivo = await planilha(["001", "003"]);

  console.log("1. Administrador autorizado");

  const admin = await enviar("admin", arquivo);

  assert.equal(admin.status, 200, JSON.stringify(admin.corpo));
  assert.equal(admin.corpo.gravacaoExecutada, true);
  assert.equal(admin.corpo.inseridos, 1);
  assert.equal(admin.corpo.atualizados, 0);
  assert.equal(admin.corpo.inalterados, 1);
  assert.match(admin.cache ?? "", /no-store/);

  console.log("2. Administrador sem permissao");

  const semPermissao = await enviar(
    "admin-sem-permissao",
    arquivo
  );

  assert.equal(semPermissao.status, 403);

  console.log("3. Usuario comum");

  const comum = await enviar("comum", arquivo);
  assert.equal(comum.status, 403);

  console.log("4. Usuario anonimo");

  const anonimo = await enviar(null, arquivo);
  assert.equal(anonimo.status, 401);

  console.log("5. Formato invalido");

  const formato = await enviar(
    "admin",
    arquivo,
    "application/octet-stream"
  );

  assert.equal(formato.status, 415);

  console.log("6. Conflito de classificacao manual");

  const conflitante = await planilha(["002"]);

  const conflito = await enviar("admin", conflitante);

  assert.equal(conflito.status, 409);

  for (const resposta of [
    semPermissao, comum, anonimo, formato, conflito
  ]) {
    assert.notEqual(
      resposta.corpo.gravacaoExecutada,
      true
    );
  }

  console.log("APROVADO: seis cenarios HTTP de confirmacao.");
  console.log("APROVADO: nenhuma gravacao real executada.");
}

executar().catch(erro => {
  console.error("FALHA:", erro);
  process.exitCode = 1;
});
