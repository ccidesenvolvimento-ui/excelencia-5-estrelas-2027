"use strict";

const CABECALHOS = Object.freeze({
  coligada: "Coligada",
  filial: "Filial",
  chapa: "Chapa",
  colaborador: "Colaborador",
  dataAdmissao: "Data Admissão",
  dataDemissao: "Data Demissão",
  situacao: "Situação",
  cpf: "CPF",
  dataNascimento: "Data Nascimento",
  funcao: "Função",
  cargo: "Cargo",
  secao: "Seção",
  email: "Email",
  gestor: "Gestor",
  inicioFerias: "Data Ini. Férias",
  fimFerias: "Data Fim Férias",
  diasGozo: "Dias de Gozo",
});

function normalizar(valor) {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[.\s]+/g, " ")
    .trim()
    .toLowerCase();
}

function localizarCabecalhoRh0034(aba) {
  if (!aba || typeof aba.getRow !== "function") {
    throw new Error("Aba XLSX inválida.");
  }

  const esperados = new Map(
    Object.entries(CABECALHOS).map(([chave, nome]) => [
      normalizar(nome),
      chave,
    ])
  );

  for (
    let numero = 1;
    numero <= Math.min(aba.rowCount, 30);
    numero++
  ) {
    const linha = aba.getRow(numero);

    if (linha.cellCount > 200) {
      throw new Error("Excesso de colunas.");
    }

    const posicoes = {};
    const duplicados = [];

    for (let coluna = 1; coluna <= linha.cellCount; coluna++) {
      const texto = normalizar(linha.getCell(coluna).text);
      const chave = esperados.get(texto);

      if (!chave) continue;

      if (posicoes[chave] !== undefined) {
        duplicados.push(chave);
      } else {
        posicoes[chave] = coluna;
      }
    }

    const total = Object.keys(posicoes).length;

    if (total >= 3) {
      if (duplicados.length) {
        throw new Error(
          "Cabeçalhos repetidos: " + duplicados.join(", ")
        );
      }

      const ausentes = Object.keys(CABECALHOS)
        .filter(chave => posicoes[chave] === undefined);

      if (ausentes.length) {
        throw new Error(
          "Cabeçalhos ausentes: " + ausentes.join(", ")
        );
      }

      return Object.freeze({
        aba: aba.name,
        linhaCabecalho: numero,
        quantidadeColunas: total,
        posicoes: Object.freeze(posicoes),
        estruturaReconhecida: true,
        registrosValidados: false,
        importacaoAutorizada: false,
      });
    }
  }

  throw new Error("Cabeçalho RH0034 não identificado.");
}

module.exports = {
  CABECALHOS,
  localizarCabecalhoRh0034,
};
