"use strict";

const { createHash } = require("node:crypto");

const {
  processarNotasXlsx,
} = require("./processar-notas-xlsx.cjs");

const TIPOS = new Set([
  "produtividade",
  "dirigibilidade",
  "jornada",
  "treinamentos",
]);

const MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const LIMITE = 10 * 1024 * 1024;

async function prepararArquivoConfirmacaoNotas(
  tipo,
  buffer,
  arquivoNome,
  contentType
) {
  if (!TIPOS.has(tipo)) {
    throw new Error("Pilar invalido.");
  }

  if (
    typeof arquivoNome !== "string" ||
    arquivoNome.length < 1 ||
    arquivoNome.length > 200 ||
    arquivoNome !== arquivoNome.trim() ||
    arquivoNome.startsWith(".") ||
    arquivoNome.includes("/") ||
    arquivoNome.includes("\\") ||
    /[\x00-\x1f\x7f]/.test(arquivoNome) ||
    !/\.xlsx$/i.test(arquivoNome)
  ) {
    throw new Error("Nome de arquivo invalido.");
  }

  if (
    contentType !== MIME
  ) {
    throw new Error("Formato nao permitido.");
  }

  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length < 4 ||
    buffer.length > LIMITE ||
    buffer.subarray(0, 4).toString("hex") !==
      "504b0304"
  ) {
    throw new Error("Arquivo XLSX invalido.");
  }

  const sha256 = createHash("sha256")
    .update(buffer)
    .digest("hex");

  const resultado = await processarNotasXlsx(
    tipo,
    buffer
  );

  if (
    !resultado ||
    resultado.tipo !== tipo ||
    !Number.isSafeInteger(resultado.total) ||
    !Number.isSafeInteger(resultado.validos) ||
    !Number.isSafeInteger(resultado.invalidos) ||
    resultado.total < 1 ||
    resultado.total > 10000 ||
    resultado.invalidos !== 0 ||
    resultado.validos !== resultado.total ||
    !Array.isArray(resultado.registros) ||
    resultado.registros.length !== resultado.total ||
    resultado.gravacaoExecutada !== false
  ) {
    throw new Error(
      "Lote nao elegivel para confirmacao integral."
    );
  }

  return {
    tipo,
    arquivoNome,
    sha256,
    total: resultado.total,
    registros: resultado.registros,
    somentePreparacao: true,
    necessitaConciliacao: true,
    necessitaRevalidacaoTransacional: true,
    coberturaGlobalVerificada: false,
    podeGravar: false,
    gravacaoExecutada: false,
  };
}

module.exports = {
  prepararArquivoConfirmacaoNotas,
};
