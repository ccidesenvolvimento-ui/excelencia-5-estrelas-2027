"use strict";

const ExcelJS = require("exceljs");

const {
  validarEstruturaZipXlsx
} = require("./validar-estrutura-zip-xlsx.cjs");


const TIPOS = new Set([
  "produtividade",
  "dirigibilidade",
  "jornada",
  "treinamentos",
]);

const CABECALHO = [
  "MES DATA",
  "SEGMENTO",
  "FILIAL",
  "NOME",
  "MATRICULA",
  "NOTA",
];

function normalizar(v) {
  return String(v ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

function texto(c) {
  if (!c || c.value == null) return "";
  if (typeof c.value === "string") return c.value.trim();
  if (typeof c.value === "number") return String(c.value);
  return String(c.text ?? "").trim();
}

function competencia(c) {
  const valor = c.value;
  let ano, mes;

  if (valor instanceof Date) {
    ano = valor.getUTCFullYear();
    mes = valor.getUTCMonth() + 1;
  } else if (
    typeof valor === "number" &&
    Number.isInteger(valor) &&
    valor >= 1 &&
    valor <= 12
  ) {
    ano = 2027;
    mes = valor;
  } else {
    const s = texto(c);

    let m = /^2027-(0?[1-9]|1[0-2])(?:-[0-3][0-9])?$/.exec(s);

    if (m) {
      ano = 2027;
      mes = Number(m[1]);
    } else {
      m = /^(0?[1-9]|1[0-2])\/2027$/.exec(s);

      if (!m) return null;

      ano = 2027;
      mes = Number(m[1]);
    }
  }

  if (
    ano !== 2027 ||
    !Number.isInteger(mes) ||
    mes < 1 ||
    mes > 12
  ) return null;

  return `2027-${String(mes).padStart(2, "0")}-01`;
}

function notaValida(c) {
  const s = texto(c).replace(",", ".");

  if (!/^\d+(?:\.\d{1,2})?$/.test(s)) return null;

  const numero = Number(s);

  if (!Number.isFinite(numero) ||
      numero < 0 ||
      numero > 100) return null;

  return numero;
}

function fonteValida(c) {
  const v = normalizar(texto(c));

  if (v === "GOBRAX") return "gobrax";
  if (v === "MAXTRACK" || v === "MAX TRACK") return "maxtrack";
  if (v === "IDT") return "idt";

  return null;
}

async function processarNotasXlsx(tipo, buffer) {
  if (!TIPOS.has(tipo)) {
    throw new Error("Pilar não permitido.");
  }

  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length === 0 ||
    buffer.length > 10 * 1024 * 1024
  ) {
    throw new Error("Arquivo inválido ou acima de 10 MB.");
  }

  const livro = new ExcelJS.Workbook();

  try {
    validarEstruturaZipXlsx(buffer);
    await livro.xlsx.load(buffer);
  } catch {
    throw new Error("Não foi possível abrir a planilha XLSX.");
  }

  if (livro.worksheets.length !== 1) {
    throw new Error("É necessária exatamente uma aba.");
  }

  const aba = livro.worksheets[0];
  const esperado = tipo === "dirigibilidade"
    ? [...CABECALHO, "TIPO DE DADO"]
    : CABECALHO;

  const cabecalho = Array.from(
    { length: esperado.length },
    (_, i) => normalizar(texto(aba.getRow(2).getCell(i + 1)))
  );

  if (cabecalho.some((v, i) => v !== esperado[i])) {
    throw new Error("Cabeçalho incompatível com o modelo oficial.");
  }

  if (
    aba.rowCount > 10002 ||
    aba.getRow(2).cellCount > esperado.length
  ) {
    throw new Error("Estrutura da planilha fora dos limites.");
  }

  const registros = [];
  const erros = [];
  const vistos = new Set();

  for (let n = 3; n <= aba.rowCount; n++) {
    const linha = aba.getRow(n);
    const c = i => linha.getCell(i);

    const valores = esperado.map((_, i) => texto(c(i + 1)));

    if (valores.every(v => v === "")) continue;

    const problemas = [];
    const mes = competencia(c(1));
    const segmento = texto(c(2));
    const filial = texto(c(3));
    const nome = texto(c(4));
    const matricula = texto(c(5));
    const nota = notaValida(c(6));
    const fonte = tipo === "dirigibilidade"
      ? fonteValida(c(7))
      : null;

    if (!mes) problemas.push("Competência inválida.");
    if (!segmento) problemas.push("Segmento obrigatório.");
    if (!filial) problemas.push("Filial obrigatória.");
    if (!nome) problemas.push("Nome obrigatório.");
    if (!matricula) problemas.push("Matrícula obrigatória.");
    if (typeof c(5).value === "number") {
      problemas.push("Matrícula numérica: conferir zeros à esquerda.");
    }
    if (nota === null) problemas.push("Nota inválida.");
    if (tipo === "dirigibilidade" && !fonte) {
      problemas.push("Fonte inválida: Gobrax, Max Track ou IDT.");
    }

    for (const v of [segmento, filial, nome, matricula]) {
      if (v.length > 200) {
        problemas.push("Campo de texto acima de 200 caracteres.");
        break;
      }
    }

    if (mes && matricula) {
      const chave = JSON.stringify([mes, matricula, filial]);

      if (vistos.has(chave)) {
        problemas.push("Matrícula duplicada na competência e filial.");
      }

      vistos.add(chave);
    }

    if (problemas.length) {
      erros.push({ linha: n, problemas });
      continue;
    }

    registros.push({
      linha: n,
      competencia: mes,
      segmento,
      filial,
      nome,
      matricula,
      nota,
      fonteDirigibilidade: fonte,
    });
  }

  if (registros.length === 0 && erros.length === 0) {
    throw new Error("Planilha sem registros.");
  }

  return {
    tipo,
    total: registros.length + erros.length,
    validos: registros.length,
    invalidos: erros.length,
    registros,
    erros,
    somentePrevia: true,
    gravacaoExecutada: false,
  };
}

module.exports = { processarNotasXlsx };
