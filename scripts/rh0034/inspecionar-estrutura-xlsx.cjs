"use strict";

const ExcelJS = require("exceljs");

const {
  validarEstruturaZipXlsx
} = require("../importacoes/validar-estrutura-zip-xlsx.cjs");


const LIMITE_BYTES = 15 * 1024 * 1024;
const LIMITE_ABAS = 20;
const LIMITE_COLUNAS = 200;

function textoCelula(celula) {
  const valor = celula.value;

  if (valor === null || valor === undefined) {
    return "";
  }

  if (typeof valor === "string") {
    return valor.trim();
  }

  if (typeof valor === "number") {
    return String(valor);
  }

  if (
    typeof valor === "object" &&
    "text" in valor &&
    typeof valor.text === "string"
  ) {
    return valor.text.trim();
  }

  return "";
}

async function inspecionarEstruturaXlsx(buffer) {
  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length === 0 ||
    buffer.length > LIMITE_BYTES
  ) {
    throw new Error("Arquivo XLSX vazio ou acima do limite.");
  }

  const livro = new ExcelJS.Workbook();

  try {
    validarEstruturaZipXlsx(buffer);
    await livro.xlsx.load(buffer);
  } catch {
    throw new Error("Não foi possível interpretar o XLSX.");
  }

  if (
    livro.worksheets.length === 0 ||
    livro.worksheets.length > LIMITE_ABAS
  ) {
    throw new Error("Quantidade de abas inválida.");
  }

  const abas = livro.worksheets.map(aba => {
    let cabecalho = null;

    // Inspeção preliminar, sem presumir a linha do cabeçalho.
    for (
      let numero = 1;
      numero <= Math.min(aba.rowCount, 30);
      numero++
    ) {
      const linha = aba.getRow(numero);

      if (linha.cellCount > LIMITE_COLUNAS) {
        throw new Error("Quantidade de colunas excessiva.");
      }

      const colunas = [];

      for (let indice = 1; indice <= linha.cellCount; indice++) {
        colunas.push(textoCelula(linha.getCell(indice)));
      }

      if (colunas.some(Boolean)) {
        cabecalho = {
          linha: numero,
          colunas,
        };
        break;
      }
    }

    return {
      nome: aba.name,
      linhasInformadas: aba.rowCount,
      primeiraLinhaPreenchida: cabecalho,
    };
  });

  return {
    quantidadeAbas: abas.length,
    abas,
    validacaoDeRegistros: false,
    prontoParaImportar: false,
  };
}

module.exports = { inspecionarEstruturaXlsx };
