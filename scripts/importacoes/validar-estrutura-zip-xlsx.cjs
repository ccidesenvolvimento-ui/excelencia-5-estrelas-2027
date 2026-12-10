"use strict";

const {
  inflateRawSync
} = require("node:zlib");

const LIMITES = Object.freeze({

  compactado: 10 * 1024 * 1024,

  descompactado: 64 * 1024 * 1024,

  entrada: 32 * 1024 * 1024,

  entradas: 2048

});

function exigir(condicao) {

  if (!condicao) {

    throw new Error(
      "Estrutura ZIP do XLSX inválida ou acima dos limites."
    );

  }

}

function validarEstruturaZipXlsx(buffer) {

  exigir(Buffer.isBuffer(buffer));

  exigir(
    buffer.length >= 22 &&
    buffer.length <= LIMITES.compactado
  );

  exigir(
    buffer.readUInt32LE(0) === 0x04034b50
  );

  let eocd = -1;

  const inicioBusca = Math.max(
    0,
    buffer.length - 65557
  );

  for (
    let p = buffer.length - 22;
    p >= inicioBusca;
    p--
  ) {

    if (
      buffer.readUInt32LE(p) === 0x06054b50 &&
      p + 22 + buffer.readUInt16LE(p + 20)
        === buffer.length
    ) {

      eocd = p;

      break;

    }

  }

  exigir(eocd >= 0);

  // Nao aceitar arquivos multidisco ou ZIP64.

  exigir(
    buffer.readUInt16LE(eocd + 4) === 0 &&
    buffer.readUInt16LE(eocd + 6) === 0
  );

  const quantidade =
    buffer.readUInt16LE(eocd + 10);

  exigir(
    quantidade > 0 &&
    quantidade <= LIMITES.entradas &&
    buffer.readUInt16LE(eocd + 8) === quantidade
  );

  const tamanhoCentral =
    buffer.readUInt32LE(eocd + 12);

  const inicioCentral =
    buffer.readUInt32LE(eocd + 16);

  exigir(
    inicioCentral > 0 &&
    tamanhoCentral > 0 &&
    inicioCentral + tamanhoCentral === eocd
  );

  let cursor = inicioCentral;

  let total = 0;

  const nomes = new Set();

  const intervalos = [];

  for (
    let indice = 0;
    indice < quantidade;
    indice++
  ) {

    exigir(cursor + 46 <= eocd);

    exigir(
      buffer.readUInt32LE(cursor) === 0x02014b50
    );

    const flags =
      buffer.readUInt16LE(cursor + 8);

    const metodo =
      buffer.readUInt16LE(cursor + 10);

    const compactado =
      buffer.readUInt32LE(cursor + 20);

    const descompactado =
      buffer.readUInt32LE(cursor + 24);

    const tamanhoNome =
      buffer.readUInt16LE(cursor + 28);

    const tamanhoExtra =
      buffer.readUInt16LE(cursor + 30);

    const tamanhoComentario =
      buffer.readUInt16LE(cursor + 32);

    const disco =
      buffer.readUInt16LE(cursor + 34);

    const local =
      buffer.readUInt32LE(cursor + 42);

    const fimCentral =
      cursor + 46 +
      tamanhoNome +
      tamanhoExtra +
      tamanhoComentario;

    exigir(
      tamanhoNome > 0 &&
      fimCentral <= eocd
    );

    // Apenas STORE ou DEFLATE, sem criptografia.

    exigir(
      (flags & ~0x080e) === 0 &&
      (metodo === 0 || metodo === 8) &&
      disco === 0
    );

    exigir(
      compactado <= LIMITES.compactado &&
      descompactado <= LIMITES.entrada
    );

    total += descompactado;

    exigir(total <= LIMITES.descompactado);

    const nomeBytes = buffer.subarray(
      cursor + 46,
      cursor + 46 + tamanhoNome
    );

    const nome = nomeBytes.toString("utf8");

    exigir(
      !nome.startsWith("/") &&
      !nome.includes("\\") &&
      !/[\u0000-\u001f\u007f]/.test(nome) &&
      !nome.split("/").includes("..") &&
      !nome.split("/").includes(".") &&
      !nomes.has(nome)
    );

    nomes.add(nome);

    exigir(
      local + 30 <= inicioCentral
    );

    exigir(
      buffer.readUInt32LE(local) === 0x04034b50
    );

    exigir(
      buffer.readUInt16LE(local + 6) === flags &&
      buffer.readUInt16LE(local + 8) === metodo
    );

    if ((flags & 8) === 0) {

      exigir(
        buffer.readUInt32LE(local + 18)
          === compactado &&
        buffer.readUInt32LE(local + 22)
          === descompactado
      );

    }

    const nomeLocal =
      buffer.readUInt16LE(local + 26);

    const extraLocal =
      buffer.readUInt16LE(local + 28);

    const inicioDados =
      local + 30 + nomeLocal + extraLocal;

    const fimDados =
      inicioDados + compactado;

    exigir(
      inicioDados <= inicioCentral &&
      fimDados <= inicioCentral &&
      nomeLocal === tamanhoNome
    );

    exigir(
      buffer.subarray(
        local + 30,
        local + 30 + nomeLocal
      ).equals(nomeBytes)
    );

    intervalos.push({
      inicio: local,
      fim: fimDados
    });

    const dados = buffer.subarray(
      inicioDados,
      fimDados
    );

    if (metodo === 0) {

      exigir(
        compactado === descompactado
      );

    } else {

      // Conferir a expansao real, sem confiar
      // somente nos tamanhos declarados no ZIP.

      let expandido;

      try {

        expandido = inflateRawSync(dados, {

          maxOutputLength:
            Math.max(1, descompactado)

        });

      } catch {

        throw new Error(
          "Conteúdo compactado inválido ou excessivo."
        );

      }

      exigir(
        expandido.length === descompactado
      );

    }

    cursor = fimCentral;

  }

  exigir(cursor === eocd);

  intervalos.sort(
    (a, b) => a.inicio - b.inicio
  );

  for (
    let i = 1;
    i < intervalos.length;
    i++
  ) {

    exigir(
      intervalos[i - 1].fim <=
        intervalos[i].inicio
    );

  }

  exigir(
    nomes.has("[Content_Types].xml") &&
    nomes.has("xl/workbook.xml")
  );

  return {

    entradas: quantidade,

    bytesCompactados: buffer.length,

    bytesDescompactados: total

  };

}

module.exports = {

  LIMITES,

  validarEstruturaZipXlsx

};
