"use strict";

const ExcelJS = require("exceljs");

const {
  validarEstruturaZipXlsx
} = require("./validar-estrutura-zip-xlsx.cjs");

const crypto = require("node:crypto");

const LIMITE_BYTES = 10 * 1024 * 1024;
const LIMITE_LINHAS = 10000;

const TIPOS = Object.freeze({

  acidentes: Object.freeze({
    titulo: "SEGURANCA — ACIDENTES",
    descricao: "DESCRICAO DO ACIDENTE",
    penalizacao: "acidente"
  }),

  advertencias: Object.freeze({
    titulo: "SEGURANCA — ADVERTENCIAS",
    descricao: "DESCRICAO DA ADVERTENCIA",
    penalizacao: "advertencia"
  })

});

function normalizar(texto) {

  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();

}

function lerTexto(celula, limite, campo) {

  const valor = celula.value;

  if (typeof valor !== "string") {

    throw new Error(
      campo + ": deve ser informado como texto"
    );

  }

  const texto = valor.trim();

  if (
    !texto ||
    texto.length > limite ||
    /[\u0000-\u001f\u007f]/.test(texto)
  ) {

    throw new Error(
      campo + ": conteúdo inválido"
    );

  }

  return texto;

}

function vazia(celula) {

  const valor = celula.value;

  return valor === null ||
    valor === undefined ||
    (
      typeof valor === "string" &&
      !valor.trim()
    );

}

async function processarXlsxSeguranca({
  tipo,
  buffer,
  arquivoNome
}) {

  if (!Object.hasOwn(TIPOS, tipo)) {

    throw new Error(
      "Tipo de Segurança não autorizado"
    );

  }

  if (
    typeof arquivoNome !== "string" ||
    arquivoNome.length > 200 ||
    arquivoNome.length < 6 ||
    !/\.xlsx$/i.test(arquivoNome) ||
    /[/\\\u0000-\u001f]/.test(arquivoNome)
  ) {

    throw new Error("Nome de arquivo inválido");

  }

  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length < 4 ||
    buffer.length > LIMITE_BYTES ||
    buffer.readUInt32LE(0) !== 0x04034b50
  ) {

    throw new Error("Arquivo XLSX inválido");

  }

  const configuracao = TIPOS[tipo];

  const livro = new ExcelJS.Workbook();

  validarEstruturaZipXlsx(buffer);

  await livro.xlsx.load(buffer);

  if (
    livro.worksheets.length !== 1 ||
    livro.worksheets[0].name !== "Modelo"
  ) {

    throw new Error(
      "Estrutura do modelo oficial inválida"
    );

  }

  const aba = livro.worksheets[0];

  if (
    aba.rowCount > LIMITE_LINHAS + 2 ||
    aba.actualColumnCount > 3
  ) {

    throw new Error(
      "Limite de linhas ou colunas excedido"
    );

  }

  const titulo = normalizar(
    aba.getCell("A1").value
  );

  if (titulo !== configuracao.titulo) {

    throw new Error(
      "Modelo incompatível com a fonte selecionada"
    );

  }

  const esperados = [
    "NOME",
    "MATRICULA",
    configuracao.descricao
  ];

  for (let i = 0; i < esperados.length; i++) {

    const valor = aba.getRow(2)
      .getCell(i + 1).value;

    if (
      typeof valor !== "string" ||
      normalizar(valor) !== esperados[i]
    ) {

      throw new Error(
        "Cabeçalho oficial inválido na coluna " +
        (i + 1)
      );

    }

  }

  const registros = [];
  const erros = [];
  const vistos = new Set();

  for (
    let numero = 3;
    numero <= aba.rowCount;
    numero++
  ) {

    const linha = aba.getRow(numero);

    const celulas = [
      linha.getCell(1),
      linha.getCell(2),
      linha.getCell(3)
    ];

    if (celulas.every(vazia)) continue;

    try {

      const nome = lerTexto(
        celulas[0],
        250,
        "Nome"
      );

      const matricula = lerTexto(
        celulas[1],
        80,
        "Matrícula"
      );

      if (!/^[A-Za-z0-9._-]+$/.test(matricula)) {

        throw new Error(
          "Matrícula em formato inválido"
        );

      }

      const descricao = lerTexto(
        celulas[2],
        2000,
        "Descrição"
      );

      const identidade = JSON.stringify([
        matricula,
        normalizar(descricao)
      ]);

      if (vistos.has(identidade)) {

        throw new Error(
          "Ocorrência duplicada no arquivo"
        );

      }

      vistos.add(identidade);

      registros.push({

        linha: numero,
        nome,
        matricula,

        tipo: configuracao.penalizacao,

        descricao

      });

    } catch (erro) {

      erros.push({

        linha: numero,

        mensagem: erro.message

      });

    }

  }

  const valido = erros.length === 0;

  return {

    tipo,

    arquivoNome,

    sha256: crypto
      .createHash("sha256")
      .update(buffer)
      .digest("hex"),

    quantidade: registros.length,

    registros: valido ? registros : [],

    erros,

    valido,

    semOcorrencias:
      valido && registros.length === 0,

    fonteFechada: false,

    gravacaoExecutada: false,

    podeGravar: false

  };

}

module.exports = {
  processarXlsxSeguranca
};
