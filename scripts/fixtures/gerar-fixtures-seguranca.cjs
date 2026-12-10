"use strict";

const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");

const {
  processarXlsxSeguranca
} = require(
  "../importacoes/processar-xlsx-seguranca.cjs"
);

const destino = process.argv[2];

assert(destino);

fs.mkdirSync(
  destino,
  { recursive: true, mode: 0o700 }
);

const empresaId =
  "85000000-0000-4000-8000-000000000010";

const filialId =
  "85000000-0000-4000-8000-000000000011";

const competencia = "2027-01-01";

const participantes = [

  {
    colaboradorId:
      "85000000-0000-4000-8000-000000000021",
    matricula: "CI50A",
    categoriaId: 1
  },

  {
    colaboradorId:
      "85000000-0000-4000-8000-000000000022",
    matricula: "CI50B",
    categoriaId: 1
  },

  {
    colaboradorId:
      "85000000-0000-4000-8000-000000000023",
    matricula: "CI50C",
    categoriaId: 6
  },

  {
    colaboradorId:
      "85000000-0000-4000-8000-000000000024",
    matricula: "CI50D",
    categoriaId: 6
  }

];

async function executar() {

  const lotes = [];

  for (const tipo of [
    "acidentes",
    "advertencias"
  ]) {

    const modelo =
      tipo === "acidentes"
        ? "Modelo_Seguranca_Acidentes_2027.xlsx"
        : "Modelo_Seguranca_Advertencias_2027.xlsx";

    const livro = new ExcelJS.Workbook();

    await livro.xlsx.readFile(
      path.join(
        __dirname,
        "../../public/modelos",
        modelo
      )
    );

    if (tipo === "advertencias") {

      livro.worksheets[0].addRow([

        "Motorista ficticio D",
        "CI50D",
        "Advertencia ficticia de teste CI"

      ]);

    }

    const buffer = Buffer.from(
      await livro.xlsx.writeBuffer()
    );

    const arquivoNome =
      tipo + "-homologacao.xlsx";

    const arquivo =
      await processarXlsxSeguranca({

        tipo,
        buffer,
        arquivoNome

      });

    assert.equal(arquivo.valido, true);

    const registros = arquivo.registros.map(
      r => {

        const p = participantes.find(
          p => p.matricula === r.matricula
        );

        assert(p);

        return {

          linha: r.linha,
          colaboradorId: p.colaboradorId,
          empresaId,
          filialId,
          competencia,
          tipo: r.tipo,
          descricao: r.descricao

        };

      }
    );

    lotes.push({

      tipo,
      empresaId,
      filialId,
      competencia,
      arquivoNome,

      sha256: arquivo.sha256,

      quantidade: registros.length,

      registros,

      participantes,

      somentePreparacao: true,

      fonteFechada: false,

      coberturaGlobalVerificada: false,

      necessitaRevalidacaoTransacional: true,

      gravacaoExecutada: false,

      podeGravar: false

    });

    fs.writeFileSync(
      path.join(destino, arquivoNome),
      buffer,
      { mode: 0o600 }
    );

  }

  fs.writeFileSync(

    path.join(
      destino,
      "lotes-conciliados.json"
    ),

    JSON.stringify(lotes, null, 2),

    { mode: 0o600 }

  );

  console.log(
    "APROVADO: fixtures ficticias geradas."
  );

}

executar().catch(erro => {

  console.error(erro.message);

  process.exitCode = 1;

});
