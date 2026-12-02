"use strict";

const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");

const PORTA = Number(
  process.env.EXCELENCIA_NOTAS_HTTP_PORTA || 3195
);

const URL =
  `http://127.0.0.1:${PORTA}/api/importacoes/notas/previa?tipo=produtividade`;

const MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function criarArquivo() {
  const livro = new ExcelJS.Workbook();
  const aba = livro.addWorksheet("Modelo");

  aba.addRow(["PRODUTIVIDADE"]);
  aba.addRow([
    "MÊS|DATA",
    "SEGMENTO",
    "FILIAL",
    "NOME",
    "MATRÍCULA",
    "NOTA",
  ]);

  function adicionar(matricula, nota) {
    aba.addRow([
      "01/2027",
      "Florestal",
      "001",
      `PESSOA FICTICIA ${Number(matricula)}`,
      matricula,
      nota,
    ]);
  }

  adicionar("001", 85);
  adicionar("002", 90);
  adicionar("003", 70);
  adicionar("001", 120);

  return Buffer.from(await livro.xlsx.writeBuffer());
}

async function requisitar(papel, arquivo, tipo = MIME) {
  const resposta = await fetch(URL, {
    method: "POST",
    headers: {
      "Content-Type": tipo,
      ...(papel
        ? { Cookie: `e5_teste_notas=${papel}` }
        : {}),
    },
    body: arquivo,
    signal: AbortSignal.timeout(20000),
  });

  return {
    status: resposta.status,
    corpo: await resposta.json(),
    cache: resposta.headers.get("cache-control"),
  };
}

async function executar() {
  assert.equal(process.env.CI, "true");
  assert.equal(
    process.env.EXCELENCIA_NOTAS_TESTE_FICTICIO,
    "1"
  );

  const arquivo = await criarArquivo();

  const autorizado = await requisitar(
    "responsavel",
    arquivo
  );

  assert.equal(autorizado.status, 200);
  assert.equal(autorizado.corpo.total, 4);
  assert.equal(autorizado.corpo.validos, 3);
  assert.equal(autorizado.corpo.invalidos, 1);

  assert.equal(
    autorizado.corpo.conciliacao.conciliados,
    3
  );
  assert.equal(
    autorizado.corpo.conciliacao.bloqueados,
    0
  );

  assert.equal(
    autorizado.corpo.comparacaoNotas.total,
    3
  );
  assert.equal(
    autorizado.corpo.comparacaoNotas.novasPotenciais,
    1
  );
  assert.equal(
    autorizado.corpo.comparacaoNotas.inalteradas,
    1
  );
  assert.equal(
    autorizado.corpo.comparacaoNotas.conflitos,
    1
  );
  assert.equal(
    autorizado.corpo.comparacaoNotas.protegidasPorAjuste,
    1
  );

  assert.equal(autorizado.corpo.podeConfirmar, false);
  assert.equal(
    autorizado.corpo.gravacaoExecutada,
    false
  );

  assert.match(autorizado.cache ?? "", /no-store/);

  const json = JSON.stringify(autorizado.corpo);
  assert.equal(json.includes("PESSOA FICTICIA"), false);
  assert.equal(json.includes("71000000-0000"), false);

  console.log("APROVADO: previa HTTP com tres niveis.");
  console.log("APROVADO: ajuste administrativo protegido.");
  console.log("APROVADO: resposta sem identificadores.");

  const semPermissao = await requisitar(
    "sem-permissao",
    arquivo
  );
  assert.equal(semPermissao.status, 403);

  const anonimo = await requisitar(null, arquivo);
  assert.equal(anonimo.status, 401);

  const formato = await requisitar(
    "responsavel",
    arquivo,
    "application/octet-stream"
  );
  assert.equal(formato.status, 415);

  console.log("APROVADO: permissao e anonimato bloqueados.");
  console.log("APROVADO: formato incorreto bloqueado.");
  console.log("TESTE HTTP FICTICIO DE NOTAS APROVADO");
}

executar().catch(erro => {
  console.error("FALHA HTTP:", erro);
  process.exitCode = 1;
});
