"use strict";

const {
  localizarCabecalhoRh0034,
} = require("./mapear-cabecalho.cjs");

const LIMITE_LINHAS = 10000;

function texto(celula) {
  if (!celula || celula.value == null) return "";

  if (typeof celula.value === "string") {
    return celula.value.trim();
  }

  if (typeof celula.value === "number") {
    return String(celula.value);
  }

  return String(celula.text ?? "").trim();
}

function dataISO(celula) {
  if (!celula || celula.value == null ||
      String(celula.text ?? "").trim() === "") {
    return null;
  }

  const valor = celula.value;
  let dia, mes, ano;

  if (valor instanceof Date && !Number.isNaN(valor.getTime())) {
    dia = valor.getUTCDate();
    mes = valor.getUTCMonth() + 1;
    ano = valor.getUTCFullYear();
  } else if (typeof valor === "number") {
    // Calendario 1900 do Excel: parte decimal representa horario.
    if (
      !Number.isFinite(valor) ||
      valor < 61 ||
      valor >= 100000
    ) {
      throw new Error("serial Excel invalido");
    }

    const serial = Math.floor(valor);
    const data = new Date(
      Date.UTC(1899, 11, 30) + serial * 86400000
    );

    dia = data.getUTCDate();
    mes = data.getUTCMonth() + 1;
    ano = data.getUTCFullYear();
  } else if (typeof valor === "string") {
    const s = valor.trim();
    let partes;

    if ((partes = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s))) {
      dia = +partes[1];
      mes = +partes[2];
      ano = +partes[3];
    } else if (
      (partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s))
    ) {
      ano = +partes[1];
      mes = +partes[2];
      dia = +partes[3];
    } else {
      throw new Error("data em formato não reconhecido");
    }
  } else {
    throw new Error("data em formato não reconhecido");
  }

  if (ano < 1900 || ano > 2100) {
    throw new Error("ano fora do intervalo permitido");
  }

  const data = new Date(Date.UTC(ano, mes - 1, dia));

  if (
    data.getUTCFullYear() !== ano ||
    data.getUTCMonth() + 1 !== mes ||
    data.getUTCDate() !== dia
  ) {
    throw new Error("data inexistente");
  }

  return [
    String(ano).padStart(4, "0"),
    String(mes).padStart(2, "0"),
    String(dia).padStart(2, "0"),
  ].join("-");
}

function validarLinhasRh0034(aba) {
  const mapa = localizarCabecalhoRh0034(aba);

  if (
    aba.rowCount - mapa.linhaCabecalho > LIMITE_LINHAS
  ) {
    throw new Error("Quantidade de linhas acima do limite.");
  }

  const registros = [];
  const erros = [];
  const chavesComLinhasInvalidas = new Set();

  for (
    let numero = mapa.linhaCabecalho + 1;
    numero <= aba.rowCount;
    numero++
  ) {
    const linha = aba.getRow(numero);

    const celula = chave =>
      linha.getCell(mapa.posicoes[chave]);

    const coligada = texto(celula("coligada"));
    const filial = texto(celula("filial"));
    const chapa = texto(celula("chapa"));
    const nome = texto(celula("colaborador"));

    // Nunca copiar CPF, nascimento, email ou gestor
    // para a prévia de validação.

    if (
      !coligada && !filial && !chapa && !nome &&
      !texto(celula("situacao")) &&
      !texto(celula("funcao")) &&
      !texto(celula("dataAdmissao"))
    ) {
      continue;
    }

    const problemas = [];

    for (const [campo, valor] of [
      ["Coligada", coligada],
      ["Filial", filial],
      ["Chapa", chapa],
      ["Colaborador", nome],
    ]) {
      if (!valor) problemas.push(`${campo} obrigatório`);
      else if (valor.length > 200) {
        problemas.push(`${campo} excede o limite`);
      }
    }

    if (
      typeof celula("chapa").value === "number"
    ) {
      problemas.push(
        "Chapa numérica: conferir zeros à esquerda na origem"
      );
    }

    const datas = {};

    for (const campo of [
      "dataAdmissao",
      "dataDemissao",
      "inicioFerias",
      "fimFerias",
    ]) {
      try {
        datas[campo] = dataISO(celula(campo));
      } catch {
        problemas.push(`${campo}: data inválida`);
        datas[campo] = null;
      }
    }

    if (
      datas.dataAdmissao &&
      datas.dataDemissao &&
      datas.dataDemissao < datas.dataAdmissao
    ) {
      problemas.push("Demissão anterior à admissão");
    }

    const diasTexto = texto(celula("diasGozo"));
    const dias = diasTexto === "" ? null : Number(diasTexto);

    if (
      dias !== null &&
      (!Number.isInteger(dias) || dias < 1 || dias > 366)
    ) {
      problemas.push("Dias de gozo inválidos");
    }

    const possuiFerias = Boolean(
      datas.inicioFerias ||
      datas.fimFerias ||
      diasTexto
    );

    if (possuiFerias) {
      if (
        !datas.inicioFerias ||
        !datas.fimFerias ||
        dias === null
      ) {
        problemas.push("Período de férias incompleto");
      } else if (datas.fimFerias < datas.inicioFerias) {
        problemas.push("Fim das férias anterior ao início");
      }
    }

    if (problemas.length) {
      if (coligada && chapa) {
        chavesComLinhasInvalidas.add(
          JSON.stringify([coligada, chapa])
        );
      }

      erros.push({
        linha: numero,
        problemas,
      });
      continue;
    }

    registros.push({
      linha: numero,
      coligada,
      filial,
      chapa,
      nome,
      funcao: texto(celula("funcao")),
      cargo: texto(celula("cargo")),
      secao: texto(celula("secao")),
      situacao: texto(celula("situacao")),
      ...datas,
      diasGozo: dias,
    });
  }

  // A mesma pessoa pode aparecer por causa de Gestores diferentes.
  // Somente dados funcionais identicos podem ser consolidados.
  const grupos = new Map();

  for (const registro of registros) {
    const chave = JSON.stringify([
      registro.coligada,
      registro.chapa,
    ]);

    const grupo = grupos.get(chave) ?? [];
    grupo.push(registro);
    grupos.set(chave, grupo);
  }

  const consolidados = [];
  let linhasRepetidasConsolidadas = 0;
  let colaboradoresComDivergencia = 0;

  for (const [chave, grupo] of grupos.entries()) {
    if (chavesComLinhasInvalidas.has(chave)) {
      colaboradoresComDivergencia++;

      for (const item of grupo) {
        erros.push({
          linha: item.linha,
          problemas: [
            "Mesmo colaborador possui outra linha inválida no lote",
          ],
        });
      }

      continue;
    }

    if (grupo.length === 1) {
      consolidados.push(grupo[0]);
      continue;
    }

    const conteudo = registro => {
      const { linha, ...dados } = registro;
      return JSON.stringify(dados);
    };

    const referencia = conteudo(grupo[0]);

    if (grupo.every(item => conteudo(item) === referencia)) {
      consolidados.push(grupo[0]);
      linhasRepetidasConsolidadas += grupo.length - 1;
      continue;
    }

    colaboradoresComDivergencia++;

    for (const item of grupo) {
      erros.push({
        linha: item.linha,
        problemas: [
          "Coligada + Chapa repetidas com dados funcionais divergentes",
        ],
      });
    }
  }

  erros.sort((a, b) => a.linha - b.linha);

  return {
    aba: mapa.aba,
    linhaCabecalho: mapa.linhaCabecalho,
    linhasValidas: consolidados.length,
    linhasComErro: erros.length,
    linhasRepetidasConsolidadas,
    colaboradoresComDivergencia,
    registros: consolidados,
    erros,
    prontoParaGravar: false,
  };
}

module.exports = { validarLinhasRh0034 };
