"use strict";

// Prepara dados para futura RPC transacional.
// Este modulo NAO executa gravacoes nem certifica
// inexistencia global de notas.

const TIPOS = new Set([
  "produtividade",
  "dirigibilidade",
  "jornada",
  "treinamentos",
]);

const FONTES = new Set([
  "gobrax",
  "maxtrack",
  "idt",
]);

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function prepararConfirmacaoNotas(
  tipo,
  registros,
  arquivoNome,
  sha256
) {
  if (!TIPOS.has(tipo)) {
    throw new Error("Pilar nao autorizado pelo contrato.");
  }

  if (
    !Array.isArray(registros) ||
    registros.length < 1 ||
    registros.length > 10000
  ) {
    throw new Error("Quantidade de registros invalida.");
  }

  if (
    typeof arquivoNome !== "string" ||
    !arquivoNome.trim() ||
    arquivoNome.length > 200 ||
    !/\.xlsx$/i.test(arquivoNome)
  ) {
    throw new Error("Nome de arquivo invalido.");
  }

  if (
    typeof sha256 !== "string" ||
    !/^[a-f0-9]{64}$/.test(sha256)
  ) {
    throw new Error("Hash SHA256 invalido.");
  }

  const vistos = new Set();
  const linhas = new Set();
  const preparados = [];

  for (const registro of registros) {
    if (!registro || typeof registro !== "object") {
      throw new Error("Registro invalido.");
    }

    const {
      linha,
      colaboradorId,
      filialId,
      competencia,
      segmento,
      nota,
      fonteDirigibilidade,
    } = registro;

    if (
      !Number.isSafeInteger(linha) ||
      linha < 3 ||
      linhas.has(linha)
    ) {
      throw new Error("Linha invalida ou repetida.");
    }

    linhas.add(linha);

    if (
      typeof colaboradorId !== "string" ||
      !UUID.test(colaboradorId) ||
      typeof filialId !== "string" ||
      !UUID.test(filialId)
    ) {
      throw new Error("Identificadores invalidos.");
    }

    if (
      typeof competencia !== "string" ||
      !/^2027-(0[1-9]|1[0-2])-01$/.test(competencia)
    ) {
      throw new Error("Competencia invalida.");
    }

    if (
      typeof segmento !== "string" ||
      !segmento.trim() ||
      segmento.length > 200
    ) {
      throw new Error("Segmento invalido.");
    }

    if (
      typeof nota !== "number" ||
      !Number.isFinite(nota) ||
      nota < 0 ||
      nota > 100 ||
      !/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,2})?$/.test(
        String(nota)
      )
    ) {
      throw new Error("Nota invalida.");
    }

    if (tipo === "dirigibilidade") {
      if (!FONTES.has(fonteDirigibilidade)) {
        throw new Error("Fonte de dirigibilidade invalida.");
      }
    } else if (fonteDirigibilidade != null) {
      throw new Error("Fonte indevida para o pilar.");
    }

    const chave = JSON.stringify([
      colaboradorId,
      competencia,
      tipo,
    ]);

    if (vistos.has(chave)) {
      throw new Error("Nota duplicada no lote.");
    }

    vistos.add(chave);

    preparados.push({
      linha,
      colaboradorId,
      filialId,
      competencia,
      segmento: segmento.trim(),
      nota,
      fonteDirigibilidade:
        tipo === "dirigibilidade"
          ? fonteDirigibilidade
          : null,
    });
  }

  return {
    tipo,
    arquivoNome: arquivoNome.trim(),
    sha256,
    quantidade: preparados.length,
    registros: preparados,
    prontoParaRevalidacaoTransacional: true,
    coberturaGlobalVerificada: false,
    gravacaoExecutada: false,
  };
}

module.exports = { prepararConfirmacaoNotas };
