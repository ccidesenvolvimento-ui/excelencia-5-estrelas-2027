"use strict";

const assert = require("node:assert/strict");

const PORTA = Number(
  process.env.EXCELENCIA_NOTAS_HTTP_PORTA || 3195
);

const BASE =
  `http://127.0.0.1:${PORTA}/api/importacoes/notas/confirmar`;

async function testar({
  papel,
  tipo = "produtividade",
  corpo = "ARQUIVO-FICTICIO",
  contentType =
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} = {}) {
  const resposta = await fetch(
    `${BASE}?tipo=${encodeURIComponent(tipo)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": contentType,
        ...(papel
          ? { Cookie: `e5_teste_notas=${papel}` }
          : {}),
      },
      body: corpo,
      signal: AbortSignal.timeout(15000),
    }
  );

  const dados = await resposta.json();

  assert.equal(resposta.status, 403);
  assert.equal(
    dados.erro,
    "Confirmação de notas desabilitada."
  );
  assert.equal(dados.podeConfirmar, false);
  assert.equal(dados.gravacaoExecutada, false);
  assert.match(
    resposta.headers.get("cache-control") ?? "",
    /no-store/
  );
  assert.equal(
    resposta.headers.get("x-content-type-options"),
    "nosniff"
  );

  assert.equal(
    JSON.stringify(dados).includes("importacaoId"),
    false
  );
}

async function executar() {
  assert.equal(process.env.CI, "true");
  assert.equal(
    process.env.EXCELENCIA_NOTAS_TESTE_FICTICIO,
    "1"
  );

  await testar({ papel: "responsavel" });
  console.log("APROVADO: responsavel bloqueado.");

  await testar({ papel: "sem-permissao" });
  console.log("APROVADO: usuario sem permissao bloqueado.");

  await testar();
  console.log("APROVADO: sessao anonima bloqueada.");

  for (const tipo of [
    "produtividade",
    "dirigibilidade",
    "jornada",
    "treinamentos",
    "seguranca",
  ]) {
    await testar({ papel: "responsavel", tipo });
  }

  console.log("APROVADO: nenhum pilar libera confirmacao.");

  await testar({
    papel: "responsavel",
    corpo: '{"registros":[]}',
    contentType: "application/json",
  });

  await testar({
    papel: "responsavel",
    corpo: "CONTEUDO-XLSX-INVALIDO",
  });

  console.log("APROVADO: corpos diferentes nao liberam escrita.");
  console.log("APROVADO: resposta HTTP nao declara gravacao.");
  console.log("TESTE HTTP DE BLOQUEIO APROVADO.");
}

executar().catch(erro => {
  console.error("FALHA HTTP DE BLOQUEIO:", erro);
  process.exitCode = 1;
});
