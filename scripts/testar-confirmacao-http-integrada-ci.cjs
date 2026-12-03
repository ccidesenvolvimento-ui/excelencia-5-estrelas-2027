"use strict";

const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");
const { createHash } = require("node:crypto");

const MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function criarArquivo(nota) {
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

  aba.addRow([
    "01/2027",
    "Florestal",
    "001",
    "PESSOA FICTICIA 3",
    "003",
    nota,
  ]);

  return Buffer.from(
    await livro.xlsx.writeBuffer()
  );
}

async function executar() {
  assert.equal(
    process.env.GITHUB_ACTIONS,
    "true"
  );

  assert.equal(
    process.env.CI,
    "true"
  );

  assert.equal(
    process.env.EXCELENCIA_NOTAS_TESTE_FICTICIO,
    "1"
  );

  assert.equal(
    process.env.EXCELENCIA_NOTAS_CONFIRMACAO_CI,
    "true"
  );

  assert.equal(
    process.env.EXCELENCIA_NOTAS_PERSISTENCIA_CI,
    "true"
  );

  for (const variavel of [
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_PROJECT_REF",
    "DATABASE_URL",
  ]) {
    assert(!process.env[variavel]);
  }

  const base = "http://127.0.0.1:3200";

  const arquivoNome =
    "confirmacao-http-integrada-ci.xlsx";

  const buffer = await criarArquivo(88);

  const adulterado = await criarArquivo(99);

  async function enviar({
    rota,
    preparacaoId,
    papel = "responsavel",
    arquivo = arquivoNome,
    corpo = buffer,
    contentType = MIME,
  }) {

    const url = new URL(
      `/api/importacoes/notas/${rota}`,
      base
    );

    url.searchParams.set(
      "tipo",
      "produtividade"
    );

    url.searchParams.set(
      "arquivo",
      arquivo
    );

    if (preparacaoId !== undefined) {
      url.searchParams.set(
        "preparacaoId",
        preparacaoId
      );
    }

    const resposta = await fetch(url, {
      method: "POST",

      headers: {
        "Content-Type": contentType,

        ...(papel
          ? {
              Cookie:
                `e5_teste_notas=${papel}`,
            }
          : {}),
      },

      body: corpo,

      signal: AbortSignal.timeout(30000),
    });

    const dados = await resposta.json();

    assert.match(
      resposta.headers.get("cache-control") || "",
      /no-store/
    );

    for (const campo of [
      "assinatura",
      "assinatura_vinculo",
      "resumoRegistros",
      "usuarioId",
      "registros",
      "chave",
      "envelope",
    ]) {
      assert.equal(
        Object.hasOwn(dados, campo),
        false
      );
    }

    return {
      status: resposta.status,
      dados,
    };
  }

  function verificar(resposta, status) {
    assert.equal(
      resposta.status,
      status,
      JSON.stringify(resposta.dados)
    );

    if (status !== 200) {
      assert.notEqual(
        resposta.dados.gravacaoExecutada,
        true
      );
    }
  }

  // 1. Preparacao real pela API Next.js.

  const preparacao = await enviar({
    rota: "preparar",
  });

  verificar(preparacao, 200);

  const p = preparacao.dados;

  assert.equal(
    p.persistenciaConfirmada,
    true
  );

  assert.equal(p.quantidade, 1);

  assert.equal(
    p.gravacaoExecutada,
    false
  );

  assert.match(
    p.preparacaoId,
    /^[a-f0-9]{32}$/
  );

  assert.equal(
    p.sha256,
    createHash("sha256")
      .update(buffer)
      .digest("hex")
  );

  const entrada = {
    rota: "confirmar",
    preparacaoId: p.preparacaoId,
  };

  console.log(
    "APROVADO: preparacao HTTP persistida."
  );

  // 2. Sessao ausente.

  verificar(
    await enviar({
      ...entrada,
      papel: null,
    }),
    401
  );

  // 3. Usuario sem permissao.

  verificar(
    await enviar({
      ...entrada,
      papel: "sem-permissao",
    }),
    403
  );

  // 4. Identificador invalido.

  verificar(
    await enviar({
      ...entrada,
      preparacaoId: "invalido",
    }),
    422
  );

  // 5. Identificador inexistente.

  verificar(
    await enviar({
      ...entrada,
      preparacaoId: "f".repeat(32),
    }),
    403
  );

  // 6. Formato de corpo incorreto.

  verificar(
    await enviar({
      ...entrada,
      contentType: "application/json",
      corpo: Buffer.from("{}"),
    }),
    415
  );

  // 7. XLSX valido, mas nota adulterada.

  verificar(
    await enviar({
      ...entrada,
      corpo: adulterado,
    }),
    422
  );

  // 8. Mesmo XLSX com nome divergente.

  verificar(
    await enviar({
      ...entrada,
      arquivo: "nome-alterado.xlsx",
    }),
    422
  );

  console.log(
    "APROVADO: autenticacao e autorizacao HTTP."
  );

  console.log(
    "APROVADO: identificadores invalidos bloqueados."
  );

  console.log(
    "APROVADO: XLSX adulterado e nome divergente bloqueados."
  );

  // 9. Duas confirmacoes HTTP concorrentes.

  const respostas = await Promise.all([
    enviar(entrada),
    enviar(entrada),
  ]);

  const sucessos = respostas.filter(
    r => r.status === 200
  );

  const falhas = respostas.filter(
    r => r.status !== 200
  );

  assert.equal(sucessos.length, 1);

  assert.equal(falhas.length, 1);

  verificar(falhas[0], 403);

  const confirmacao = sucessos[0].dados;

  assert.equal(
    confirmacao.preparacaoId,
    p.preparacaoId
  );

  assert.match(
    confirmacao.importacaoId,
    /^[a-f0-9-]{36}$/i
  );

  assert.equal(
    confirmacao.inseridos,
    1
  );

  assert.equal(
    confirmacao.preparacaoConsumida,
    true
  );

  assert.equal(
    confirmacao.gravacaoExecutada,
    true
  );

  // 10. Replay apos confirmacao concluida.

  verificar(
    await enviar(entrada),
    403
  );

  console.log(
    "APROVADO: apenas uma confirmacao HTTP concorrente."
  );

  console.log(
    "APROVADO: replay HTTP bloqueado."
  );

  console.log(
    "APROVADO: resposta sem dados internos de integridade."
  );

  console.log(
    "FLUXO HTTP INTEGRADO APROVADO."
  );
}

executar().catch(erro => {
  console.error(
    "FALHA CONFIRMACAO HTTP:",
    erro.message
  );

  process.exitCode = 1;
});
