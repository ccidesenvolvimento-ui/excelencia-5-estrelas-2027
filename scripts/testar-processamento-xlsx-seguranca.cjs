"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const ExcelJS = require("exceljs");

const {
  processarXlsxSeguranca
} = require(
  "./importacoes/processar-xlsx-seguranca.cjs"
);

const arquivos = {

  acidentes:
    "Modelo_Seguranca_Acidentes_2027.xlsx",

  advertencias:
    "Modelo_Seguranca_Advertencias_2027.xlsx"

};

let total = 0;

function aprovado(descricao) {

  total++;

  console.log("APROVADO:", descricao);

}

async function modelo(tipo) {

  const livro = new ExcelJS.Workbook();

  await livro.xlsx.readFile(
    path.join(
      __dirname,
      "../public/modelos",
      arquivos[tipo]
    )
  );

  return livro;

}

async function processar(
  tipo,
  linhas = [],
  alterar = null,
  modeloTipo = tipo
) {

  const livro = await modelo(modeloTipo);

  const aba = livro.worksheets[0];

  for (const valores of linhas) {

    aba.addRow(valores);

  }

  if (alterar) alterar(livro, aba);

  const buffer = Buffer.from(
    await livro.xlsx.writeBuffer()
  );

  return processarXlsxSeguranca({

    tipo,
    buffer,

    arquivoNome: arquivos[modeloTipo]

  });

}

function somenteLeitura(r) {

  assert.equal(r.fonteFechada, false);
  assert.equal(r.gravacaoExecutada, false);
  assert.equal(r.podeGravar, false);

}

async function executar() {

  for (const tipo of Object.keys(arquivos)) {

    const descricao =
      "Ocorrência fictícia de homologação";

    const registro = [
      "Motorista ficticio D",
      "CI50D",
      descricao
    ];

    const valido = await processar(
      tipo,
      [registro]
    );

    assert.equal(valido.valido, true);
    assert.equal(valido.quantidade, 1);
    assert.equal(valido.registros.length, 1);

    assert.equal(
      valido.registros[0].matricula,
      "CI50D"
    );

    assert.equal(
      valido.registros[0].descricao,
      descricao
    );

    assert.equal(
      valido.registros[0].tipo,

      tipo === "acidentes"
        ? "acidente"
        : "advertencia"
    );

    assert.match(
      valido.sha256,
      /^[a-f0-9]{64}$/
    );

    somenteLeitura(valido);

    aprovado(tipo + ": modelo oficial válido");

    const vazio = await processar(tipo);

    assert.equal(vazio.valido, true);
    assert.equal(vazio.quantidade, 0);
    assert.equal(vazio.semOcorrencias, true);

    somenteLeitura(vazio);

    aprovado(
      tipo + ": arquivo sem ocorrências não fecha fonte"
    );

    const duplicado = await processar(
      tipo,
      [registro, registro]
    );

    assert.equal(duplicado.valido, false);
    assert.equal(duplicado.registros.length, 0);
    assert.equal(duplicado.erros.length, 1);

    aprovado(tipo + ": duplicidade bloqueada");

    const incompleto = await processar(
      tipo,
      [
        registro,
        ["Motorista ficticio C", "CI50C", null]
      ]
    );

    assert.equal(incompleto.valido, false);

    assert.equal(
      incompleto.registros.length,
      0
    );

    aprovado(
      tipo + ": uma linha inválida bloqueia todo o lote"
    );

    const matriculaNumerica = await processar(
      tipo,
      [
        ["Motorista ficticio D", 123, descricao]
      ]
    );

    assert.equal(
      matriculaNumerica.valido,
      false
    );

    aprovado(
      tipo + ": matrícula numérica ambígua rejeitada"
    );

    const formula = await processar(
      tipo,
      [
        [
          "Motorista ficticio D",
          "CI50D",
          {
            formula: '"Descrição"',
            result: "Descrição"
          }
        ]
      ]
    );

    assert.equal(formula.valido, false);

    aprovado(tipo + ": fórmula rejeitada");

    const duasOcorrencias = await processar(
      tipo,
      [
        registro,
        [
          registro[0],
          registro[1],
          "Segunda ocorrência fictícia"
        ]
      ]
    );

    assert.equal(
      duasOcorrencias.valido,
      true
    );

    assert.equal(
      duasOcorrencias.quantidade,
      2
    );

    aprovado(
      tipo + ": ocorrências distintas do mesmo motorista"
    );

    await assert.rejects(
      () => processar(
        tipo,
        [],
        (_livro, aba) => {
          aba.getCell("B2").value = "CODIGO";
        }
      ),
      /Cabeçalho/
    );

    aprovado(tipo + ": cabeçalho adulterado rejeitado");

    await assert.rejects(
      () => processar(
        tipo,
        [],
        livro => {
          livro.addWorksheet("Extra");
        }
      ),
      /Estrutura/
    );

    aprovado(tipo + ": aba adicional rejeitada");

    const outro = tipo === "acidentes"
      ? "advertencias"
      : "acidentes";

    await assert.rejects(
      () => processar(
        tipo,
        [],
        null,
        outro
      ),
      /incompatível/
    );

    aprovado(tipo + ": troca de fonte rejeitada");

  }

  await assert.rejects(
    () => processarXlsxSeguranca({

      tipo: "seguranca",

      buffer: Buffer.from("invalido"),

      arquivoNome: "teste.xlsx"

    }),
    /Tipo/
  );

  aprovado("Importação direta de nota de Segurança rejeitada");

  await assert.rejects(
    () => processarXlsxSeguranca({

      tipo: "acidentes",

      buffer: Buffer.from("invalido"),

      arquivoNome: "teste.xlsx"

    }),
    /XLSX/
  );

  aprovado("Arquivo inválido rejeitado");

  await assert.rejects(
    () => processarXlsxSeguranca({

      tipo: "acidentes",

      buffer: Buffer.alloc(
        11 * 1024 * 1024
      ),

      arquivoNome: "teste.xlsx"

    }),
    /XLSX/
  );

  aprovado("Arquivo acima do limite rejeitado");

  assert.equal(total, 23);

  console.log();
  console.log(total + "/23 testes aprovados");

  console.log(
    "=== PROCESSAMENTO XLSX DE SEGURANCA APROVADO ==="
  );

}

executar().catch(erro => {

  console.error(erro);

  process.exitCode = 1;

});
