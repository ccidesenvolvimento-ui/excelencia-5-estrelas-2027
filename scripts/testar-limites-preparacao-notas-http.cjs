"use strict";

const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");

const PORTA = Number(
  process.env.EXCELENCIA_NOTAS_HTTP_PORTA || 3195
);

const BASE =
  `http://127.0.0.1:${PORTA}/api/importacoes/notas/preparar`;

const MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const LIMITE = 10 * 1024 * 1024;

async function arquivoXlsx({
  filial = "001",
  matricula = "003",
  nota = 70,
  segundaNota = null,
} = {}) {
  const livro = new ExcelJS.Workbook();
  const aba = livro.addWorksheet("Modelo");

  aba.addRow(["PRODUTIVIDADE"]);
  aba.addRow([
    "MÊS|DATA", "SEGMENTO", "FILIAL",
    "NOME", "MATRÍCULA", "NOTA",
  ]);

  function adicionar(id, valor) {
    aba.addRow([
      "01/2027",
      "Florestal",
      filial,
      `PESSOA FICTICIA ${Number(id)}`,
      id,
      valor,
    ]);
  }

  adicionar(matricula, nota);

  if (segundaNota !== null) {
    adicionar("002", segundaNota);
  }

  return Buffer.from(await livro.xlsx.writeBuffer());
}

async function requisitar({
  corpo,
  papel = "responsavel",
  tipo = "produtividade",
  nome = "produtividade.xlsx",
  mime = MIME,
} = {}) {
  const url = new URL(BASE);

  url.searchParams.set("tipo", tipo);
  url.searchParams.set("arquivo", nome);

  const resposta = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": mime,
      ...(papel
        ? { Cookie: `e5_teste_notas=${papel}` }
        : {}),
    },
    body: corpo,
    signal: AbortSignal.timeout(30000),
  });

  const dados = await resposta.json();

  assert.match(
    resposta.headers.get("cache-control") ?? "",
    /no-store/
  );

  assert.equal(
    resposta.headers.get("x-content-type-options"),
    "nosniff"
  );

  // Nenhuma resposta pode devolver identificadores,
  // cadastros ou o conteudo integral do XLSX.
  const texto = JSON.stringify(dados);

  for (const proibido of [
    "PESSOA FICTICIA",
    "71000000-0000",
    "colaboradorId",
    "filialId",
    "registros",
    "importacaoId",
  ]) {
    assert.equal(
      texto.includes(proibido),
      false,
      `Vazamento na resposta: ${proibido}`
    );
  }

  assert.notEqual(dados.gravacaoExecutada, true);
  assert.notEqual(dados.podeConfirmar, true);

  return {
    status: resposta.status,
    dados,
  };
}

async function verificarRejeicao(
  nome,
  opcoes,
  statusEsperado
) {
  const resposta = await requisitar(opcoes);

  assert.equal(
    resposta.status,
    statusEsperado,
    `${nome}: ${JSON.stringify(resposta.dados)}`
  );

  console.log("APROVADO:", nome);
}

async function executar() {
  assert.equal(process.env.CI, "true");
  assert.equal(
    process.env.EXCELENCIA_NOTAS_TESTE_FICTICIO,
    "1"
  );
  assert.equal(
    process.env.EXCELENCIA_IMPORTACOES_NOTAS_PREPARACAO_ENABLED,
    "true"
  );

  const valido = await arquivoXlsx();

  const ok = await requisitar({ corpo: valido });

  assert.equal(ok.status, 200);
  assert.equal(ok.dados.quantidade, 1);
  assert.equal(ok.dados.novasPotenciais, 1);
  assert.equal(ok.dados.podeConfirmar, false);
  assert.equal(ok.dados.gravacaoExecutada, false);
  assert.equal(
    ok.dados.coberturaGlobalVerificada,
    false
  );

  console.log(
    "APROVADO: referencia valida somente leitura."
  );

  await verificarRejeicao(
    "corpo vazio rejeitado",
    { corpo: Buffer.alloc(0) },
    413
  );

  await verificarRejeicao(
    "corpo ausente rejeitado",
    { corpo: undefined },
    413
  );

  const grande = Buffer.alloc(LIMITE + 1);
  grande.writeUInt32BE(0x504b0304, 0);

  await verificarRejeicao(
    "arquivo acima de 10 MB rejeitado",
    { corpo: grande },
    413
  );

  await verificarRejeicao(
    "estrutura ZIP invalida rejeitada",
    { corpo: Buffer.from("NAO E XLSX") },
    422
  );

  await verificarRejeicao(
    "XLSX corrompido rejeitado",
    { corpo: Buffer.from("504b0304", "hex") },
    422
  );

  await verificarRejeicao(
    "filial fora do escopo rejeitada",
    {
      corpo: await arquivoXlsx({
        filial: "999",
      }),
    },
    422
  );

  await verificarRejeicao(
    "matricula inexistente rejeitada",
    {
      corpo: await arquivoXlsx({
        matricula: "999",
      }),
    },
    422
  );

  await verificarRejeicao(
    "lote misto rejeitado integralmente",
    {
      corpo: await arquivoXlsx({
        segundaNota: 150,
      }),
    },
    422
  );

  await verificarRejeicao(
    "nota existente rejeitada",
    {
      corpo: await arquivoXlsx({
        matricula: "001",
        nota: 85,
      }),
    },
    422
  );

  await verificarRejeicao(
    "usuario sem permissao rejeitado",
    {
      corpo: valido,
      papel: "sem-permissao",
    },
    403
  );

  await verificarRejeicao(
    "usuario anonimo rejeitado",
    {
      corpo: valido,
      papel: null,
    },
    401
  );

  await verificarRejeicao(
    "pilar seguranca rejeitado",
    {
      corpo: valido,
      tipo: "seguranca",
    },
    422
  );

  await verificarRejeicao(
    "nome com caminho rejeitado",
    {
      corpo: valido,
      nome: "../notas.xlsx",
    },
    422
  );

  await verificarRejeicao(
    "MIME incorreto rejeitado",
    {
      corpo: valido,
      mime: "application/json",
    },
    415
  );

  console.log(
    "TESTES DE LIMITES HTTP APROVADOS."
  );
  console.log(
    "NENHUMA CONFIRMACAO EXECUTADA."
  );
}

executar().catch(erro => {
  console.error("FALHA SEGURANCA HTTP:", erro);
  process.exitCode = 1;
});
