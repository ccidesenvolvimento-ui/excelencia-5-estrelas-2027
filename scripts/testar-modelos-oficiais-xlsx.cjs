"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const ExcelJS = require("exceljs");

const {
  processarNotasXlsx,
} = require("./importacoes/processar-notas-xlsx.cjs");

const {
  conciliarNotas,
} = require("./importacoes/conciliar-notas.cjs");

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

    // Todos os identificadores devem utilizar texto.
    for (const campo of ["FILIAL", "MATRÍCULA"]) {

      const indice = colunas.indexOf(campo);

      if (indice === -1) continue;

      assert.equal(
        aba.getColumn(indice + 1).numFmt,
        "@",
        `Formato incorreto: ${nome}/${campo}`
      );

      assert(
        aba.getRow(2).getCell(indice + 1).note,
        `Orientacao ausente: ${nome}/${campo}`
      );
    }

    if (tipo) {
      await assert.rejects(
        processarNotasXlsx(tipo, buffer),
        /Planilha sem registros/
      );

      // Reutilizar o proprio modelo oficial.
      // Cada cenario recebe uma copia em memoria.

      for (const identificacao of [
        "001",
        "1",
        1,
        "FILIAL FICTICIA",
        "filial ficticia",
        "001-FILIAL FICTICIA",
        "1 - FILIAL FICTICIA",
      ]) {

        const preenchido = new ExcelJS.Workbook();

        await preenchido.xlsx.load(buffer);

        const folha = preenchido.worksheets[0];

        const valores = [
          "01/2027",
          "Florestal",
          identificacao,
          "PESSOA FICTICIA 3",
          "003",
          88,
        ];

        if (tipo === "dirigibilidade") {
          valores.push("Gobrax");
        }

        folha.addRow(valores);

        const bytes = Buffer.from(
          await preenchido.xlsx.writeBuffer()
        );

        const resultado =
          await processarNotasXlsx(tipo, bytes);

        assert.equal(resultado.total, 1);
        assert.equal(resultado.validos, 1);
        assert.equal(resultado.invalidos, 0);

        assert.equal(
          resultado.registros[0].matricula,
          "003"
        );

        const conciliacao = conciliarNotas(
          resultado.registros,
          [{
            id: "filial-teste",
            empresa_id: "empresa-teste",
            codigo: "001",
            nome: "FILIAL FICTICIA",
          }],
          [{
            id: "motorista-teste",
            empresa_id: "empresa-teste",
            filial_id: "filial-teste",
            matricula: "003",
            nome: "PESSOA FICTICIA 3",
            participa_programa: true,
            categoria_id: 1,
          }],
          [{
            id: 1,
            nome: "Florestal",
          }],
          ["filial-teste"]
        );

        assert.equal(conciliacao.conciliados, 1);

        assert.equal(conciliacao.bloqueados, 0);

        assert.equal(
          conciliacao.registros[0].filialId,
          "filial-teste"
        );

        assert.equal(
          conciliacao.registros[0].colaboradorId,
          "motorista-teste"
        );

        assert.equal(
          conciliacao.gravacaoExecutada,
          false
        );

        console.log(
          "APROVADO:",
          nome,
          JSON.stringify(identificacao)
        );
      }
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
