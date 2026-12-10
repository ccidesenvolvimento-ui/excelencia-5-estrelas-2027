"use strict";

const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");
const JSZip = require("jszip");

const {
  validarEstruturaZipXlsx,
  LIMITES
} = require("./importacoes/validar-estrutura-zip-xlsx.cjs");

let aprovados = 0;

async function teste(nome, executar) {

  await executar();

  aprovados++;

  console.log("APROVADO:", nome);

}

async function executar() {

  const livro = new ExcelJS.Workbook();

  const aba = livro.addWorksheet("Modelo");

  aba.addRow(["Planilha ficticia"]);

  const original = Buffer.from(
    await livro.xlsx.writeBuffer()
  );

  await teste(
    "XLSX valido do ExcelJS",
    () => {

      const resultado =
        validarEstruturaZipXlsx(original);

      assert(resultado.entradas > 0);

      assert(
        resultado.bytesDescompactados > 0
      );

    }
  );

  await teste(
    "Arquivo vazio rejeitado",
    () => assert.throws(() =>
      validarEstruturaZipXlsx(
        Buffer.alloc(0)
      )
    )
  );

  await teste(
    "Arquivo acima de 10 MiB rejeitado",
    () => assert.throws(() =>
      validarEstruturaZipXlsx(
        Buffer.alloc(
          LIMITES.compactado + 1
        )
      )
    )
  );

  await teste(
    "ZIP truncado rejeitado",
    () => assert.throws(() =>
      validarEstruturaZipXlsx(
        original.subarray(
          0,
          original.length - 10
        )
      )
    )
  );

  await teste(
    "Arquivo sem estrutura XLSX rejeitado",
    async () => {

      const zip = new JSZip();

      zip.file("teste.txt", "teste");

      const buffer = await zip.generateAsync({
        type: "nodebuffer"
      });

      assert.throws(() =>
        validarEstruturaZipXlsx(buffer)
      );

    }
  );

  await teste(
    "Caminho relativo indevido rejeitado",
    async () => {

      const zip = await JSZip.loadAsync(
        original
      );

      zip.file("../invalido.txt", "teste");

      const buffer = await zip.generateAsync({
        type: "nodebuffer"
      });

      assert.throws(() =>
        validarEstruturaZipXlsx(buffer)
      );

    }
  );

  await teste(
    "Quantidade excessiva de entradas rejeitada",
    async () => {

      const zip = await JSZip.loadAsync(
        original
      );

      for (
        let i = 0;
        i < LIMITES.entradas + 1;
        i++
      ) {

        zip.file(
          `teste-${i}.txt`,
          "x"
        );

      }

      const buffer = await zip.generateAsync({
        type: "nodebuffer"
      });

      assert.throws(() =>
        validarEstruturaZipXlsx(buffer)
      );

    }
  );

  await teste(
    "Tamanho declarado inconsistente rejeitado",
    () => {

      const alterado = Buffer.from(
        original
      );

      const eocd =
        alterado.length - 22;

      assert.equal(
        alterado.readUInt32LE(eocd),
        0x06054b50
      );

      const central =
        alterado.readUInt32LE(eocd + 16);

      alterado.writeUInt32LE(
        LIMITES.entrada + 1,
        central + 24
      );

      assert.throws(() =>
        validarEstruturaZipXlsx(alterado)
      );

    }
  );


  await teste(
    "Expansao real acima do tamanho declarado rejeitada",
    async () => {

      const zip = await JSZip.loadAsync(original);

      zip.file(
        "xl/teste-expansao.xml",
        Buffer.alloc(1024 * 1024, 65),
        { compression: "DEFLATE" }
      );

      const buffer = await zip.generateAsync({
        type: "nodebuffer",
        compression: "DEFLATE"
      });

      const eocd = buffer.length - 22;

      let cursor = buffer.readUInt32LE(eocd + 16);

      let encontrado = false;

      while (cursor < eocd) {

        const tamanhoNome =
          buffer.readUInt16LE(cursor + 28);

        const nome = buffer.subarray(
          cursor + 46,
          cursor + 46 + tamanhoNome
        ).toString("utf8");

        if (nome === "xl/teste-expansao.xml") {

          const local =
            buffer.readUInt32LE(cursor + 42);

          buffer.writeUInt32LE(128, cursor + 24);

          buffer.writeUInt32LE(128, local + 22);

          encontrado = true;

          break;

        }

        cursor += 46 +
          tamanhoNome +
          buffer.readUInt16LE(cursor + 30) +
          buffer.readUInt16LE(cursor + 32);

      }

      assert(encontrado);

      assert.throws(() =>
        validarEstruturaZipXlsx(buffer)
      );

    }
  );

  await teste(
    "Entrada individual acima de 32 MiB rejeitada",
    async () => {

      const zip = await JSZip.loadAsync(original);

      zip.file(
        "xl/teste-limite.xml",
        Buffer.alloc(LIMITES.entrada + 1, 65),
        { compression: "DEFLATE" }
      );

      const buffer = await zip.generateAsync({
        type: "nodebuffer",
        compression: "DEFLATE"
      });

      assert(
        buffer.length < LIMITES.compactado
      );

      assert.throws(() =>
        validarEstruturaZipXlsx(buffer)
      );

    }
  );

  await teste(
    "Expansao acumulada acima de 64 MiB rejeitada",
    async () => {

      const zip = await JSZip.loadAsync(original);

      const parte = Buffer.alloc(
        22 * 1024 * 1024,
        65
      );

      for (let i = 0; i < 3; i++) {

        zip.file(
          `xl/teste-acumulado-${i}.xml`,
          parte,
          { compression: "DEFLATE" }
        );

      }

      const buffer = await zip.generateAsync({
        type: "nodebuffer",
        compression: "DEFLATE"
      });

      assert(
        buffer.length < LIMITES.compactado
      );

      assert.throws(() =>
        validarEstruturaZipXlsx(buffer)
      );

    }
  );

  await teste(
    "Entrada criptografada rejeitada",
    () => {

      const buffer = Buffer.from(original);

      const eocd = buffer.length - 22;

      const central =
        buffer.readUInt32LE(eocd + 16);

      const local =
        buffer.readUInt32LE(central + 42);

      buffer.writeUInt16LE(
        buffer.readUInt16LE(central + 8) | 1,
        central + 8
      );

      buffer.writeUInt16LE(
        buffer.readUInt16LE(local + 6) | 1,
        local + 6
      );

      assert.throws(() =>
        validarEstruturaZipXlsx(buffer)
      );

    }
  );

  assert.equal(aprovados, 12);

  console.log(
    `=== PROTECAO ZIP APROVADA: ${aprovados}/12 ===`
  );


}

executar().catch(erro => {

  console.error(erro.message);

  process.exitCode = 1;

});
