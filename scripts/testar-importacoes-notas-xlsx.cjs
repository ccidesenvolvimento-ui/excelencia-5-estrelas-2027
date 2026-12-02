"use strict";

const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");

const {
  processarNotasXlsx,
} = require("./importacoes/processar-notas-xlsx.cjs");

const CABECALHO = [
  "MÊS|DATA",
  "SEGMENTO",
  "FILIAL",
  "NOME",
  "MATRÍCULA",
  "NOTA",
];

async function arquivo(tipo, linhas) {
  const livro = new ExcelJS.Workbook();
  const aba = livro.addWorksheet("Avaliacoes");

  aba.addRow([tipo.toUpperCase()]);
  aba.addRow(
    tipo === "dirigibilidade"
      ? [...CABECALHO, "TIPO DE DADO"]
      : CABECALHO
  );

  for (const linha of linhas) aba.addRow(linha);

  return Buffer.from(await livro.xlsx.writeBuffer());
}

async function executar() {
  for (const tipo of [
    "produtividade",
    "dirigibilidade",
    "jornada",
    "treinamentos",
  ]) {
    const base = [
      "01/2027",
      "Florestal",
      "Filial Teste",
      "Pessoa Fictícia",
      "000123",
      85.5,
    ];

    const linha = tipo === "dirigibilidade"
      ? [...base, "Max Track"]
      : base;

    const buffer = await arquivo(tipo, [linha]);
    const resultado = await processarNotasXlsx(tipo, buffer);

    assert.equal(resultado.validos, 1);
    assert.equal(resultado.invalidos, 0);
    assert.equal(resultado.registros[0].matricula, "000123");
    assert.equal(resultado.registros[0].competencia, "2027-01-01");
    assert.equal(resultado.registros[0].nota, 85.5);
    assert.equal(resultado.gravacaoExecutada, false);

    if (tipo === "dirigibilidade") {
      assert.equal(
        resultado.registros[0].fonteDirigibilidade,
        "maxtrack"
      );
    }

    const repetido = await arquivo(tipo, [linha, linha]);
    const resultadoRepetido =
      await processarNotasXlsx(tipo, repetido);

    assert.equal(resultadoRepetido.invalidos, 1);

    const invalido = [...linha];
    invalido[5] = 101;

    const resultadoInvalido = await processarNotasXlsx(
      tipo,
      await arquivo(tipo, [invalido])
    );

    assert.equal(resultadoInvalido.invalidos, 1);

    console.log("APROVADO:", tipo);
  }

  await assert.rejects(
    processarNotasXlsx("seguranca", Buffer.from("x")),
    /Pilar não permitido/
  );

  console.log("APROVADO: quatro pilares e bloqueios.");
  console.log("Nenhuma consulta ou gravacao no banco.");
}

executar().catch(erro => {
  console.error(erro);
  process.exitCode = 1;
});
