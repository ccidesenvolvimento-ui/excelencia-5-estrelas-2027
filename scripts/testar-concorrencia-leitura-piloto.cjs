"use strict";

const assert = require("node:assert/strict");

const {
  limitarConcorrenciaPiloto: limitar
} = require("./importacoes/limitar-concorrencia-piloto.cjs");

const aguardar = ms => new Promise(
  resolve => setTimeout(resolve, ms)
);

async function executar() {

  for (const tipo of ["identidade", "leitura"]) {

    let ativos = 0;
    let maximo = 0;

    const resultados = await Promise.all(

      Array.from(
        { length: 18 },
        (_, indice) => limitar(tipo, async () => {

          ativos++;

          maximo = Math.max(maximo, ativos);

          try {

            await aguardar(15);

            return indice;

          } finally {

            ativos--;

          }

        })
      )

    );

    assert.equal(resultados.length, 18);

    assert.equal(maximo, 2);

    assert.equal(ativos, 0);

    console.log(
      "APROVADO:", tipo,
      "18 operacoes, maximo de 2 simultaneas"
    );

  }

  await assert.rejects(

    limitar("leitura", async () => {
      throw new Error("Falha simulada");
    }),

    /Falha simulada/

  );

  assert.equal(

    await limitar("leitura", async () => 42),

    42

  );

  console.log(
    "APROVADO: liberacao da vaga apos falha."
  );

  let liberar;

  const bloqueio = new Promise(
    resolve => { liberar = resolve; }
  );

  const ocupantes = Array.from(

    { length: 26 },

    () => limitar(
      "identidade",
      () => bloqueio
    )

  );

  try {

    await assert.rejects(

      limitar("identidade", async () => 1),

      erro => erro.code === "PILOTO_CAPACIDADE"

    );

  } finally {

    liberar();

    await Promise.all(ocupantes);

  }

  console.log(
    "APROVADO: fila excessiva bloqueada."
  );

  assert.equal(

    await limitar("identidade", async () => 7),

    7

  );

  console.log(
    "APROVADO: recuperacao apos saturacao."
  );

  await assert.rejects(

    limitar("invalido", async () => 1),

    /Tipo de concorrencia invalido/

  );

  console.log(
    "APROVADO: tipo desconhecido bloqueado."
  );

  console.log(
    "=== CONTROLE DE CONCORRENCIA APROVADO: 6/6 ==="
  );

}

executar().catch(erro => {

  console.error(erro.message);

  process.exitCode = 1;

});
