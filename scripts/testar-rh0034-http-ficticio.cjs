"use strict";

const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");

const { CABECALHOS } = require(
  "./rh0034/mapear-cabecalho.cjs"
);

const PORTA = Number(
  process.env.EXCELENCIA_RH0034_HTTP_PORTA || 3196
);

const URL = `http://127.0.0.1:${PORTA}/api/rh0034/previa`;

async function criarPlanilha() {
  const livro = new ExcelJS.Workbook();
  const aba = livro.addWorksheet("RH0034");

  aba.addRow(Object.values(CABECALHOS));

  function adicionar(chapa, funcao) {
    const pessoa = {
      coligada: "01",
      filial: "001",
      chapa,
      colaborador: "PESSOA FICTICIA",
      dataAdmissao: 45222,
      situacao: "ATIVO",
      funcao,
      cargo: "MOTORISTA",
      secao: "OPERACAO TESTE",
      gestor: "GESTOR FICTICIO",
    };

    aba.addRow(
      Object.keys(CABECALHOS).map(
        chave => pessoa[chave] ?? null
      )
    );
  }

  adicionar("001", "Motorista de Truck");
  adicionar("002", "Motorista de Truck");
  adicionar("003", "Motorista de Truck");
  adicionar("004", "Manobrista");

  return Buffer.from(await livro.xlsx.writeBuffer());
}

async function requisitar(papel, arquivo, tipo) {
  const resposta = await fetch(URL, {
    method: "POST",
    headers: {
      "Content-Type": tipo,
      ...(papel
        ? { Cookie: `e5_teste_rh0034=${papel}` }
        : {}),
    },
    body: arquivo,
    signal: AbortSignal.timeout(15000),
  });

  const corpo = await resposta.json();

  return {
    status: resposta.status,
    corpo,
    cache: resposta.headers.get("cache-control"),
  };
}

async function executar() {
  assert.equal(process.env.CI, "true");
  assert.equal(
    process.env.EXCELENCIA_RH0034_TESTE_FICTICIO,
    "1"
  );

  const arquivo = await criarPlanilha();

  console.log("--- Cenario 1: administrador autorizado ---");

  const admin = await requisitar(
    "admin",
    arquivo,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );

  assert.equal(admin.status, 200);
  assert.equal(admin.corpo.tipo, "rh0034");
  assert.equal(admin.corpo.linhasValidas, 4);
  assert.equal(admin.corpo.linhasComErro, 0);

  assert.equal(
    admin.corpo.classificacao.categoriaTruckToco,
    3
  );
  assert.equal(
    admin.corpo.classificacao.naoParticipantes,
    1
  );

  const comparacao = admin.corpo.comparacao;

  assert.equal(comparacao.semAlteracoes, 1);
  assert.equal(comparacao.atualizacoes, 0);
  assert.equal(comparacao.inclusoesPotenciais, 2);
  assert.equal(comparacao.inclusoesConfirmadas, 0);
  assert.equal(comparacao.bloqueados, 1);
  assert.equal(comparacao.conflitosManuais, 1);
  assert.equal(
    comparacao.classificacoesManuaisCompativeis,
    1
  );
  assert.equal(
    comparacao.coberturaGlobalVerificada,
    false
  );

  assert.equal(admin.corpo.podeConfirmar, false);
  assert.equal(admin.corpo.gravacaoExecutada, false);

  assert.match(admin.cache ?? "", /no-store/);

  const texto = JSON.stringify(admin.corpo);

  assert.equal(
    texto.includes("PESSOA FICTICIA"),
    false
  );
  assert.equal(
    texto.includes("71000000-0000"),
    false
  );

  console.log("APROVADO: previa HTTP 200.");
  console.log("APROVADO: contagens e bloqueios.");
  console.log("APROVADO: resposta sem dados pessoais.");

  console.log("--- Cenario 2: administrador sem permissao ---");

  const semPermissao = await requisitar(
    "admin-sem-permissao",
    arquivo,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );

  assert.equal(semPermissao.status, 403);
  assert.equal(
    semPermissao.corpo.gravacaoExecutada,
    undefined
  );

  console.log("APROVADO: acesso negado HTTP 403.");

  console.log("--- Cenario 3: usuario comum ---");

  const comum = await requisitar(
    "comum",
    arquivo,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );

  assert.equal(comum.status, 403);

  console.log("APROVADO: usuario comum bloqueado.");

  console.log("--- Cenario 4: usuario anonimo ---");

  const anonimo = await requisitar(
    null,
    arquivo,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );

  assert.equal(anonimo.status, 401);

  console.log("APROVADO: anonimato bloqueado.");

  console.log("--- Cenario 5: formato nao permitido ---");

  const formato = await requisitar(
    "admin",
    arquivo,
    "application/octet-stream"
  );

  assert.equal(formato.status, 415);

  console.log("APROVADO: formato rejeitado.");

  console.log("TESTE HTTP FICTICIO RH0034 APROVADO");
}

executar().catch(erro => {
  console.error("FALHA NO TESTE HTTP:", erro);
  process.exitCode = 1;
});
