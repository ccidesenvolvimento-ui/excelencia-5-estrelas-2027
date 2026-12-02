"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const ExcelJS = require("exceljs");

const {
  processarNotasXlsx,
} = require("./importacoes/processar-notas-xlsx.cjs");

const COMUNS = [
  "MÊS|DATA",
  "SEGMENTO",
  "FILIAL",
  "NOME",
  "MATRÍCULA",
  "NOTA",
];

const modelos = [
  ["Produtividade", "produtividade", COMUNS],
  [
    "Dirigibilidade",
    "dirigibilidade",
    [...COMUNS, "TIPO DE DADO"],
  ],
  ["Jornada", "jornada", COMUNS],
  ["Treinamentos", "treinamentos", COMUNS],
  [
    "Seguranca_Advertencias",
    null,
    ["NOME", "MATRÍCULA", "DESCRIÇÃO DA ADVERTÊNCIA"],
  ],
  [
    "Seguranca_Acidentes",
    null,
    ["NOME", "MATRÍCULA", "DESCRIÇÃO DO ACIDENTE"],
  ],
];

async function executar() {
  for (const [nome, tipo, colunas] of modelos) {
    const caminho =
      `public/modelos/Modelo_${nome}_2027.xlsx`;

    const buffer = fs.readFileSync(caminho);

    const livro = new ExcelJS.Workbook();
    await livro.xlsx.load(buffer);

    assert.equal(livro.worksheets.length, 1);

    const aba = livro.worksheets[0];

    const encontrados = colunas.map((_, i) =>
      String(aba.getRow(2).getCell(i + 1).value ?? "")
    );

    assert.deepEqual(
      encontrados,
      colunas,
      `Cabeçalho incorreto: ${nome}`
    );

    assert.equal(
      aba.rowCount,
      2,
      `Modelo contém linhas extras: ${nome}`
    );

    if (tipo) {
      await assert.rejects(
        processarNotasXlsx(tipo, buffer),
        /Planilha sem registros/
      );
    }

    console.log("APROVADO:", nome);
  }

  console.log(
    "APROVADO: seis modelos oficiais compatíveis."
  );
  console.log(
    "APROVADO: modelos vazios rejeitados pelo importador."
  );
  console.log(
    "NENHUMA gravação ou conexão corporativa."
  );
}

executar().catch(erro => {
  console.error(erro);
  process.exitCode = 1;
});
