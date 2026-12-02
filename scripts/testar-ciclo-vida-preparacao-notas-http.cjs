"use strict";

const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");
const { createHash } = require("node:crypto");

const PORTA = Number(
  process.env.EXCELENCIA_NOTAS_HTTP_PORTA || 3195
);

const BASE =
  `http://127.0.0.1:${PORTA}`;

const MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function criarArquivo() {
  const livro = new ExcelJS.Workbook();
  const aba = livro.addWorksheet("Modelo");

  aba.addRow(["PRODUTIVIDADE"]);
  aba.addRow([
    "MÊS|DATA", "SEGMENTO", "FILIAL",
    "NOME", "MATRÍCULA", "NOTA",
  ]);

  aba.addRow([
    "01/2027",
    "Florestal",
    "001",
    "PESSOA FICTICIA 3",
    "003",
    70,
  ]);

  return Buffer.from(await livro.xlsx.writeBuffer());
}

async function preparar({
  buffer,
  papel = "responsavel",
  arquivoNome = "produtividade.xlsx",
}) {
  const url = new URL(
    "/api/importacoes/notas/preparar",
    BASE
  );

  url.searchParams.set("tipo", "produtividade");
  url.searchParams.set("arquivo", arquivoNome);

  const resposta = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": MIME,
      ...(papel === null
        ? {}
        : { Cookie: `e5_teste_notas=${papel}` }),
    },
    body: buffer,
    signal: AbortSignal.timeout(20000),
  });

  const dados = await resposta.json();

  assert.match(
    resposta.headers.get("cache-control") || "",
    /no-store/
  );

  assert.equal(
    resposta.headers.get("x-content-type-options"),
    "nosniff"
  );

  const texto = JSON.stringify(dados);

  for (const proibido of [
    "PESSOA FICTICIA",
    "71000000-0000",
    "colaboradorId",
    "filialId",
    "usuarioId",
    "assinatura",
    "resumoRegistros",
    "importacaoId",
  ]) {
    assert.equal(
      texto.includes(proibido),
      false,
      `Resposta expôs: ${proibido}`
    );
  }

  assert.notEqual(dados.podeConfirmar, true);
  assert.notEqual(dados.gravacaoExecutada, true);

  return {
    status: resposta.status,
    dados,
  };
}

function validarPreparacao(resposta, sha256) {
  assert.equal(resposta.status, 200);
  assert.equal(resposta.dados.sha256, sha256);
  assert.equal(resposta.dados.quantidade, 1);
  assert.equal(resposta.dados.novasPotenciais, 1);
  assert.equal(
    resposta.dados.integridadeLocalVerificada,
    true
  );
  assert.equal(
    resposta.dados.coberturaGlobalVerificada,
    false
  );
  assert.equal(
    resposta.dados.necessitaRevalidacaoTransacional,
    true
  );
  assert.equal(resposta.dados.podeConfirmar, false);
  assert.equal(resposta.dados.gravacaoExecutada, false);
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

  const buffer = await criarArquivo();

  const sha256 = createHash("sha256")
    .update(buffer)
    .digest("hex");

  // Preparacao inicial.
  const primeira = await preparar({ buffer });

  validarPreparacao(primeira, sha256);

  console.log(
    "APROVADO: primeira preparacao somente leitura."
  );

  // Repetir uma leitura pode produzir novo resultado.
  // Nao representa gravacao nem confirmacao.
  const repetida = await preparar({ buffer });

  validarPreparacao(repetida, sha256);

  console.log(
    "APROVADO: repeticao sem confirmacao."
  );

  // O usuario que perdeu a permissao nao pode
  // aproveitar o resultado obtido pelo responsavel.
  // A fixture representa dois papeis distintos,
  // simulando a mudanca de contexto entre chamadas.
  const semPermissao = await preparar({
    buffer,
    papel: "sem-permissao",
  });

  assert.equal(semPermissao.status, 403);

  console.log(
    "APROVADO: novo contexto sem permissao bloqueado."
  );

  // Uma chamada sem sessao nunca herda a autorizacao
  // da requisicao anterior.
  const anonimo = await preparar({
    buffer,
    papel: null,
  });

  assert.equal(anonimo.status, 401);

  console.log(
    "APROVADO: chamada anonima subsequente bloqueada."
  );

  // O nome faz parte do vinculo HMAC, mas a API
  // nao entrega uma assinatura reutilizavel.
  const outroNome = await preparar({
    buffer,
    arquivoNome: "reenvio.xlsx",
  });

  validarPreparacao(outroNome, sha256);

  assert.equal(
    outroNome.dados.sha256,
    primeira.dados.sha256
  );

  console.log(
    "APROVADO: hash dos bytes preservado no reenvio."
  );

  // Arquivo alterado nao deve reaproveitar a
  // preparacao original como autorizacao.
  const alterado = Buffer.from(buffer);
  alterado[alterado.length - 1] ^= 1;

  const adulterado = await preparar({
    buffer: alterado,
  });

  assert.notEqual(
    adulterado.dados.podeConfirmar,
    true
  );
  assert.notEqual(
    adulterado.dados.gravacaoExecutada,
    true
  );

  console.log(
    "APROVADO: bytes modificados nao autorizam gravacao."
  );

  // Rota de confirmacao continua bloqueada,
  // inclusive quando a flag de CI esta habilitada.
  const confirmar = await fetch(
    `${BASE}/api/importacoes/notas/confirmar`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: "e5_teste_notas=responsavel",
      },
      body: JSON.stringify({
        tipo: "produtividade",
        sha256,
      }),
      signal: AbortSignal.timeout(20000),
    }
  );

  const confirmacao = await confirmar.json();

  assert.equal(confirmar.status, 403);
  assert.equal(
    confirmacao.gravacaoExecutada,
    false
  );

  console.log(
    "APROVADO: confirmacao HTTP permanece bloqueada."
  );

  console.log(
    "TESTES DO CICLO DE VIDA APROVADOS."
  );
  console.log(
    "NENHUMA GRAVACAO OU CONFIRMACAO EXECUTADA."
  );
}

executar().catch(erro => {
  console.error("FALHA CICLO DE VIDA:", erro);
  process.exitCode = 1;
});
