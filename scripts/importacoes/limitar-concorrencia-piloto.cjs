"use strict";

const LIMITE = 2;
const MAX_ESPERA = 24;
const PRAZO_MS = 8000;

const CHAVE = Symbol.for(
  "excelencia2027.concorrencia-pg-piloto.v1"
);

const estados = globalThis[CHAVE] ??= new Map();

function obterEstado(tipo) {

  if (!["identidade", "leitura"].includes(tipo)) {
    throw new Error("Tipo de concorrencia invalido.");
  }

  if (!estados.has(tipo)) {
    estados.set(tipo, {
      ativos: 0,
      fila: []
    });
  }

  return estados.get(tipo);

}

function indisponivel() {

  const erro = new Error(
    "Capacidade temporariamente indisponivel."
  );

  erro.code = "PILOTO_CAPACIDADE";

  return erro;

}

function despachar(estado) {

  while (
    estado.ativos < LIMITE &&
    estado.fila.length > 0
  ) {

    const entrada = estado.fila.shift();

    clearTimeout(entrada.timer);

    estado.ativos++;

    entrada.resolve();

  }

}

async function adquirir(estado) {

  if (
    estado.ativos < LIMITE &&
    estado.fila.length === 0
  ) {

    estado.ativos++;

    return;

  }

  if (estado.fila.length >= MAX_ESPERA) {

    throw indisponivel();

  }

  await new Promise((resolve, reject) => {

    const entrada = {
      resolve,
      timer: null
    };

    entrada.timer = setTimeout(() => {

      const indice = estado.fila.indexOf(entrada);

      if (indice >= 0) {

        estado.fila.splice(indice, 1);

        reject(indisponivel());

      }

    }, PRAZO_MS);

    estado.fila.push(entrada);

    despachar(estado);

  });

}

async function limitarConcorrenciaPiloto(
  tipo,
  executar
) {

  if (typeof executar !== "function") {

    throw new Error("Operacao invalida.");

  }

  const estado = obterEstado(tipo);

  await adquirir(estado);

  try {

    return await executar();

  } finally {

    estado.ativos--;

    despachar(estado);

  }

}

module.exports = {
  limitarConcorrenciaPiloto
};
