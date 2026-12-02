"use strict";

const assert = require("node:assert/strict");

const {
  verificarLoteConfirmacaoNotas,
} = require(
  "./importacoes/verificar-lote-confirmacao-notas.cjs"
);

const PESSOA =
  "78000000-0000-4000-8000-000000000021";

const FILIAL =
  "78000000-0000-4000-8000-000000000011";

const NOTA_ID =
  "78000000-0000-4000-8000-000000000030";

function lote() {
  return {
    tipo: "produtividade",
    arquivoNome: "produtividade.xlsx",
    sha256: "a".repeat(64),
    quantidade: 1,
    registros: [{
      linha: 3,
      colaboradorId: PESSOA,
      filialId: FILIAL,
      competencia: "2027-01-01",
      segmento: "Florestal",
      nota: 85.29,
      fonteDirigibilidade: null,
    }],
    somentePreparacao: true,
    prontoParaRevalidacaoTransacional: true,
    necessitaComparacaoNotas: true,
    necessitaRevalidacaoTransacional: true,
    coberturaGlobalVerificada: false,
    podeGravar: false,
    gravacaoExecutada: false,
  };
}

function consulta(notas = [], ajustes = []) {
  return {
    notas,
    ajustes,
    somenteLeitura: true,
    coberturaGlobalVerificada: false,
  };
}

function notaExistente(valor = 85.29) {
  return {
    id: NOTA_ID,
    colaborador_id: PESSOA,
    competencia: "2027-01-01",
    estrela: "produtividade",
    nota: String(valor),
    fonte_dirigibilidade: null,
  };
}

function rejeitar(l, c, motivo) {
  assert.throws(
    () => verificarLoteConfirmacaoNotas(l, c),
    Error
  );
  console.log("APROVADO:", motivo);
}

function executar() {
  const aprovado = verificarLoteConfirmacaoNotas(
    lote(),
    consulta()
  );

  assert.equal(aprovado.quantidade, 1);
  assert.equal(aprovado.novasPotenciais, 1);
  assert.equal(
    aprovado.comparacaoNotasVisiveisConcluida,
    true
  );
  assert.equal(
    aprovado.necessitaComparacaoNotas,
    false
  );
  assert.equal(
    aprovado.necessitaRevalidacaoTransacional,
    true
  );
  assert.equal(
    aprovado.coberturaGlobalVerificada,
    false
  );
  assert.equal(aprovado.podeGravar, false);
  assert.equal(aprovado.gravacaoExecutada, false);

  console.log(
    "APROVADO: nota potencialmente nova identificada."
  );

  rejeitar(
    lote(),
    consulta([notaExistente()]),
    "nota identica existente bloqueada."
  );

  rejeitar(
    lote(),
    consulta([notaExistente(90)]),
    "nota divergente existente bloqueada."
  );

  rejeitar(
    lote(),
    consulta(
      [notaExistente()],
      [{ id: 1, nota_mensal_id: NOTA_ID }]
    ),
    "nota com ajuste administrativo bloqueada."
  );

  rejeitar(
    lote(),
    consulta(
      [notaExistente(), notaExistente()]
    ),
    "catalogo de notas duplicadas bloqueado."
  );

  const incompleta = consulta();
  incompleta.somenteLeitura = false;

  rejeitar(
    lote(),
    incompleta,
    "consulta sem garantia de leitura bloqueada."
  );

  const falsaCobertura = consulta();
  falsaCobertura.coberturaGlobalVerificada = true;

  rejeitar(
    lote(),
    falsaCobertura,
    "afirmacao de cobertura global rejeitada."
  );

  const repetido = lote();
  repetido.quantidade = 2;
  repetido.registros.push({
    ...repetido.registros[0],
    linha: 4,
  });

  rejeitar(
    repetido,
    consulta(),
    "duplicidade interna bloqueada."
  );

  const dois = lote();
  dois.quantidade = 2;
  dois.registros.push({
    ...dois.registros[0],
    linha: 4,
    competencia: "2027-02-01",
  });

  const doisAprovados = verificarLoteConfirmacaoNotas(
    dois,
    consulta()
  );

  assert.equal(doisAprovados.novasPotenciais, 2);
  assert.equal(doisAprovados.podeGravar, false);

  console.log(
    "APROVADO: lote de duas notas novas."
  );

  rejeitar(
    dois,
    consulta([notaExistente()]),
    "uma nota existente bloqueia lote inteiro."
  );

  console.log(
    "APROVADO: ausencia visivel nao certifica ausencia global."
  );

  console.log(
    "NENHUMA RPC OU GRAVACAO EXECUTADA."
  );
}

executar();
