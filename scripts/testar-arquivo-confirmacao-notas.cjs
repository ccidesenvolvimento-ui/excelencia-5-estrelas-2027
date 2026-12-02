"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const ExcelJS = require("exceljs");

const {
  prepararArquivoConfirmacaoNotas,
} = require(
  "./importacoes/preparar-arquivo-confirmacao-notas.cjs"
);

const MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function gerarArquivo({
  nota = 85.29,
  fonte = null,
  tipo = "produtividade",
  segundaInvalida = false,
} = {}) {
  const livro = new ExcelJS.Workbook();
  const aba = livro.addWorksheet("Modelo");

  aba.addRow([tipo.toUpperCase()]);

  const colunas = [
    "MÊS|DATA",
    "SEGMENTO",
    "FILIAL",
    "NOME",
    "MATRÍCULA",
    "NOTA",
  ];

  if (tipo === "dirigibilidade") {
    colunas.push("TIPO DE DADO");
  }

  aba.addRow(colunas);

  function linha(matricula, valor) {
    const dados = [
      "01/2027",
      "Florestal",
      "001",
      "PESSOA FICTICIA",
      matricula,
      valor,
    ];

    if (tipo === "dirigibilidade") {
      dados.push(fonte);
    }

    aba.addRow(dados);
  }

  linha("001", nota);

  if (segundaInvalida) {
    linha("002", 150);
  }

  return Buffer.from(await livro.xlsx.writeBuffer());
}

async function rejeitar(fn, descricao) {
  await assert.rejects(fn);
  console.log("APROVADO:", descricao);
}

async function executar() {
  const arquivo = await gerarArquivo();

  const resultado =
    await prepararArquivoConfirmacaoNotas(
      "produtividade",
      arquivo,
      "produtividade.xlsx",
      MIME
    );

  const hashEsperado = createHash("sha256")
    .update(arquivo)
    .digest("hex");

  assert.equal(resultado.sha256, hashEsperado);
  assert.equal(resultado.tipo, "produtividade");
  assert.equal(resultado.total, 1);
  assert.equal(resultado.registros.length, 1);
  assert.equal(resultado.registros[0].linha, 3);
  assert.equal(resultado.registros[0].nota, 85.29);
  assert.equal(resultado.podeGravar, false);
  assert.equal(resultado.gravacaoExecutada, false);
  assert.equal(
    resultado.necessitaRevalidacaoTransacional,
    true
  );

  console.log(
    "APROVADO: SHA256 calculado dos bytes originais."
  );
  console.log(
    "APROVADO: nota valida preservada."
  );

  const arquivoInvalido = await gerarArquivo({
    segundaInvalida: true,
  });

  await rejeitar(
    () => prepararArquivoConfirmacaoNotas(
      "produtividade",
      arquivoInvalido,
      "produtividade.xlsx",
      MIME
    ),
    "uma linha invalida bloqueia o lote inteiro."
  );

  await rejeitar(
    () => prepararArquivoConfirmacaoNotas(
      "seguranca",
      arquivo,
      "seguranca.xlsx",
      MIME
    ),
    "seguranca excluida do fluxo."
  );

  await rejeitar(
    () => prepararArquivoConfirmacaoNotas(
      "produtividade",
      arquivo,
      "../arquivo.xlsx",
      MIME
    ),
    "nome de arquivo inseguro rejeitado."
  );

  await rejeitar(
    () => prepararArquivoConfirmacaoNotas(
      "produtividade",
      arquivo,
      "notas.xlsx",
      "application/json"
    ),
    "MIME incorreto rejeitado."
  );

  await rejeitar(
    () => prepararArquivoConfirmacaoNotas(
      "produtividade",
      Buffer.from("falso xlsx"),
      "notas.xlsx",
      MIME
    ),
    "arquivo com assinatura invalida rejeitado."
  );


  for (const nome of [
    "notas janeiro.xlsx",
    "PRODUTIVIDADE.XLSX",
  ]) {
    const preparado =
      await prepararArquivoConfirmacaoNotas(
        "produtividade",
        arquivo,
        nome,
        MIME
      );

    assert.equal(preparado.arquivoNome, nome);
  }

  console.log(
    "APROVADO: nomes XLSX legitimos aceitos."
  );

  for (const nome of [
    "pasta/arquivo.xlsx",
    "pasta\\arquivo.xlsx",
    ".oculto.xlsx",
    "notas\njaneiro.xlsx",
  ]) {
    await rejeitar(
      () => prepararArquivoConfirmacaoNotas(
        "produtividade",
        arquivo,
        nome,
        MIME
      ),
      "nome inseguro bloqueado."
    );
  }

  const direcao = await gerarArquivo({
    tipo: "dirigibilidade",
    fonte: "Gobrax",
  });

  const resultadoDirecao =
    await prepararArquivoConfirmacaoNotas(
      "dirigibilidade",
      direcao,
      "dirigibilidade.xlsx",
      MIME
    );

  assert.equal(
    resultadoDirecao.registros[0].fonteDirigibilidade,
    "gobrax"
  );

  console.log(
    "APROVADO: fonte de dirigibilidade preservada."
  );

  for (const tipo of [
    "jornada",
    "treinamentos",
  ]) {
    const dados = await gerarArquivo({ tipo });

    const preparado =
      await prepararArquivoConfirmacaoNotas(
        tipo,
        dados,
        tipo + ".xlsx",
        MIME
      );

    assert.equal(preparado.total, 1);
    assert.equal(preparado.podeGravar, false);
  }

  console.log(
    "APROVADO: quatro pilares preparados."
  );
  console.log(
    "NENHUMA RPC OU GRAVACAO EXECUTADA."
  );
}

executar().catch(erro => {
  console.error("FALHA PREPARACAO:", erro);
  process.exitCode = 1;
});
