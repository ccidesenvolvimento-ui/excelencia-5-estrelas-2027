"use strict";

const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");
const { createHash } = require("node:crypto");

const PORTA = Number(
  process.env.EXCELENCIA_NOTAS_HTTP_PORTA || 3195
);

const BASE =
  `http://127.0.0.1:${PORTA}/api/importacoes/notas/preparar`;

const MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function criarXlsx(matricula, nota) {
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
    `PESSOA FICTICIA ${Number(matricula)}`,
    matricula,
    nota,
  ]);

  return Buffer.from(await livro.xlsx.writeBuffer());
}

async function requisitar({
  papel = "responsavel",
  buffer,
  nome = "produtividade.xlsx",
  tipo = "produtividade",
  mime = MIME,
}) {
  const url = new URL(BASE);
  url.searchParams.set("tipo", tipo);
  url.searchParams.set("arquivo", nome);

  const resposta = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": mime,
      ...(papel
        ? { Cookie: `e5_teste_notas=${papel}` }
        : {}),
    },
    body: buffer,
    signal: AbortSignal.timeout(20000),
  });

  return {
    status: resposta.status,
    dados: await resposta.json(),
    cache: resposta.headers.get("cache-control"),
    nosniff: resposta.headers.get("x-content-type-options"),
  };
}

async function executar() {
  assert.equal(process.env.CI, "true");
  assert.equal(
    process.env.EXCELENCIA_NOTAS_TESTE_FICTICIO,
    "1"
  );

  assert.equal(
    process.env.EXCELENCIA_IMPORTACOES_NOTAS_PREPARACAO_ENABLED,
    "true"
  );

  assert.match(
    process.env.EXCELENCIA_NOTAS_HMAC_KEY_HEX ?? "",
    /^[a-f0-9]{64}$/i
  );

  // Na fixture existente, a pessoa 003 não tem nota.
  // As pessoas 001 e 002 têm notas anteriores.
  const novo = await criarXlsx("003", 70);
  const resposta = await requisitar({ buffer: novo });

  assert.equal(resposta.status, 200);
  assert.equal(resposta.dados.quantidade, 1);
  assert.equal(resposta.dados.novasPotenciais, 1);
  assert.equal(
    resposta.dados.sha256,
    createHash("sha256").update(novo).digest("hex")
  );
  assert.equal(
    resposta.dados.integridadeLocalVerificada,
    true
  );
  assert.equal(resposta.dados.podeConfirmar, false);
  assert.equal(resposta.dados.gravacaoExecutada, false);
  assert.equal(
    resposta.dados.coberturaGlobalVerificada,
    false
  );
  assert.match(resposta.cache ?? "", /no-store/);
  assert.equal(resposta.nosniff, "nosniff");

  const texto = JSON.stringify(resposta.dados);
  assert.equal(texto.includes("PESSOA FICTICIA"), false);
  assert.equal(texto.includes("71000000-0000"), false);
  assert.equal(texto.includes("matricula"), false);
  assert.equal(texto.includes("usuarioId"), false);
  assert.equal(texto.includes("assinatura"), false);
  assert.equal(texto.includes("resumoRegistros"), false);

  console.log("APROVADO: preparacao HTTP sem gravacao.");
  console.log("APROVADO: resposta sem dados pessoais.");

  const existente = await criarXlsx("001", 85);

  assert.equal(
    (await requisitar({ buffer: existente })).status,
    422
  );

  console.log("APROVADO: nota existente bloqueada.");

  const invalido = await criarXlsx("003", 150);

  assert.equal(
    (await requisitar({ buffer: invalido })).status,
    422
  );

  console.log("APROVADO: nota invalida bloqueada.");

  assert.equal(
    (await requisitar({
      papel: "sem-permissao",
      buffer: novo,
    })).status,
    403
  );

  assert.equal(
    (await requisitar({
      papel: null,
      buffer: novo,
    })).status,
    401
  );

  console.log("APROVADO: permissoes e anonimato.");

  assert.equal(
    (await requisitar({
      buffer: novo,
      tipo: "seguranca",
    })).status,
    422
  );

  assert.equal(
    (await requisitar({
      buffer: novo,
      nome: "../arquivo.xlsx",
    })).status,
    422
  );

  assert.equal(
    (await requisitar({
      buffer: novo,
      mime: "application/json",
    })).status,
    415
  );

  console.log("APROVADO: tipo, nome e MIME bloqueados.");

  console.log(
    "TESTE HTTP DE PREPARACAO APROVADO."
  );
  console.log(
    "NENHUMA CONFIRMACAO EXECUTADA."
  );
}

executar().catch(erro => {
  console.error("FALHA HTTP PREPARACAO:", erro);
  process.exitCode = 1;
});
