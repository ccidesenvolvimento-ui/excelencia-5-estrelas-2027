"use strict";

const ExcelJS = require("exceljs");

const {
  validarEstruturaZipXlsx
} = require("../importacoes/validar-estrutura-zip-xlsx.cjs");


const {
  localizarCabecalhoRh0034,
} = require("./mapear-cabecalho.cjs");

const {
  validarLinhasRh0034,
} = require("./validar-linhas.cjs");

const {
  resumirClassificacaoRh0034,
} = require("./classificar-participacao.cjs");

const LIMITE_BYTES = 15 * 1024 * 1024;
const LIMITE_ABAS = 20;

async function processarXlsxRh0034(buffer) {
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
    throw new Error("Arquivo XLSX inválido ou corrompido.");
  }

  if (
    livro.worksheets.length === 0 ||
    livro.worksheets.length > LIMITE_ABAS
  ) {
    throw new Error("Quantidade de abas não permitida.");
  }

  const candidatas = [];

  for (const aba of livro.worksheets) {
    try {
      localizarCabecalhoRh0034(aba);
      candidatas.push(aba);
    } catch {
      // Abas sem contrato RH0034 não são processadas.
    }
  }

  if (candidatas.length !== 1) {
    throw new Error(
      candidatas.length === 0
        ? "Nenhuma aba com as 17 colunas RH0034 foi encontrada."
        : "Mais de uma aba RH0034 encontrada; seleção ambígua."
    );
  }

  const resultado = validarLinhasRh0034(candidatas[0]);

  if (resultado.linhasValidas === 0 &&
      resultado.linhasComErro === 0) {
    throw new Error("A RH0034 não contém registros.");
  }

  const classificacao = resumirClassificacaoRh0034(
    resultado.registros
  );

  return {
    tipo: "rh0034",
    aba: resultado.aba,
    linhaCabecalho: resultado.linhaCabecalho,
    totalAnalisado:
      resultado.linhasValidas +
      resultado.linhasComErro +
      (resultado.linhasRepetidasConsolidadas ?? 0),
    colaboradoresValidos: resultado.linhasValidas,
    linhasValidas: resultado.linhasValidas,
    linhasComErro: resultado.linhasComErro,
    linhasRepetidasConsolidadas:
      resultado.linhasRepetidasConsolidadas ?? 0,
    colaboradoresComDivergencia:
      resultado.colaboradoresComDivergencia ?? 0,
    classificacao,
    registros: resultado.registros,
    erros: resultado.erros,
    podeConfirmar: false,
    gravacaoExecutada: false,
  };
}

module.exports = { processarXlsxRh0034 };
