"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const vm = require("node:vm");

const codigo = fs.readFileSync(
  "src/lib/contrato-confirmacao-interface.ts",
  "utf8"
);

const compilado = ts.transpileModule(codigo, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;

const modulo = { exports: {} };

vm.runInNewContext(compilado, {
  module: modulo,
  exports: modulo.exports,
});

const {
  avaliarConfirmacaoInterface: avaliar,
  interpretarConfirmacaoInterface: interpretar,
} = modulo.exports;

const agora = 1800000000000;

const preparacao = {
  tipo: "produtividade",
  quantidade: 1,
  integridadeLocalVerificada: true,
  coberturaGlobalVerificada: false,
  necessitaRevalidacaoTransacional: true,
  podeConfirmar: false,
  gravacaoExecutada: false,
  persistenciaConfirmada: true,
  preparacaoId: "a".repeat(32),
  expiraEm: agora + 300000,
};

const contexto = {
  ambienteTesteAutorizado: true,
  cienciaResponsavel: true,
  ocupado: false,
  confirmacaoAnterior: false,
  necessitaConciliacao: false,
  agora,
};

assert.equal(
  avaliar(preparacao, contexto).habilitada,
  true
);

console.log(
  "APROVADO: preparacao valida em ambiente autorizado."
);

for (const [nome, alteracoes] of [
  ["ambiente nao autorizado", {
    ambienteTesteAutorizado: false,
  }],
  ["sem ciencia do responsavel", {
    cienciaResponsavel: false,
  }],
  ["operacao em andamento", {
    ocupado: true,
  }],
  ["confirmacao anterior", {
    confirmacaoAnterior: true,
  }],
  ["resultado pendente de conciliacao", {
    necessitaConciliacao: true,
  }],
  ["expiracao exata", {
    agora: preparacao.expiraEm,
  }],
  ["expiracao posterior", {
    agora: preparacao.expiraEm + 1,
  }],
]) {
  assert.equal(
    avaliar(
      preparacao,
      { ...contexto, ...alteracoes }
    ).habilitada,
    false
  );

  console.log("APROVADO: bloqueio de", nome);
}

assert.equal(
  avaliar(null, contexto).habilitada,
  false
);

for (const [nome, alteracoes] of [
  ["somente leitura", {
    persistenciaConfirmada: undefined,
  }],
  ["identificador invalido", {
    preparacaoId: "invalido",
  }],
  ["quantidade zerada", {
    quantidade: 0,
  }],
  ["sem integridade", {
    integridadeLocalVerificada: false,
  }],
  ["sem validade", {
    expiraEm: undefined,
  }],
  ["gravacao anterior", {
    gravacaoExecutada: true,
  }],
]) {
  assert.equal(
    avaliar(
      { ...preparacao, ...alteracoes },
      contexto
    ).habilitada,
    false
  );

  console.log("APROVADO: bloqueio de", nome);
}

const esperada = {
  tipo: preparacao.tipo,
  preparacaoId: preparacao.preparacaoId,
  quantidade: preparacao.quantidade,
};

const sucesso = {
  tipo: esperada.tipo,
  preparacaoId: esperada.preparacaoId,
  importacaoId:
    "71000000-0000-4000-8000-000000000099",
  inseridos: 1,
  preparacaoConsumida: true,
  gravacaoExecutada: true,
};

const confirmada = interpretar(
  200,
  sucesso,
  esperada
);

assert.equal(confirmada.estado, "confirmada");

assert.equal(
  confirmada.comprovante.inseridos,
  1
);

console.log("APROVADO: comprovante consistente.");

for (const [nome, alteracoes] of [
  ["pilar divergente", {
    tipo: "jornada",
  }],
  ["preparacao divergente", {
    preparacaoId: "b".repeat(32),
  }],
  ["quantidade divergente", {
    inseridos: 2,
  }],
  ["importacao invalida", {
    importacaoId: "invalido",
  }],
  ["preparacao nao consumida", {
    preparacaoConsumida: false,
  }],
  ["gravacao nao comprovada", {
    gravacaoExecutada: false,
  }],
  ["conciliacao necessaria", {
    necessitaConciliacao: true,
  }],
]) {
  assert.equal(
    interpretar(
      200,
      { ...sucesso, ...alteracoes },
      esperada
    ).estado,
    "indeterminada"
  );

  console.log(
    "APROVADO: resposta inconsistente:",
    nome
  );
}

for (const status of [
  401, 403, 409, 413, 415, 422, 503,
]) {
  assert.equal(
    interpretar(
      status,
      {
        erro: "Rejeicao explicita.",
        gravacaoExecutada: false,
      },
      esperada
    ).estado,
    "rejeitada"
  );
}

console.log(
  "APROVADO: rejeicoes explicitas identificadas."
);

for (const [status, resposta] of [
  [503, {
    resultadoIndeterminado: true,
    necessitaConciliacao: true,
  }],
  [503, {
    necessitaConciliacao: true,
  }],
  [503, {
    erro: "Falha desconhecida.",
  }],
  [403, {
    erro: "Sem confirmacao de nao gravacao.",
  }],
  [500, null],
  [200, null],
  [200, {}],
  [0, null],
]) {
  assert.equal(
    interpretar(
      status,
      resposta,
      esperada
    ).estado,
    "indeterminada"
  );
}

console.log(
  "APROVADO: falhas ambiguas exigem conciliacao."
);

console.log(
  "CONTRATO DA INTERFACE DE CONFIRMACAO APROVADO."
);

console.log(
  "NENHUMA RPC OU GRAVACAO EXECUTADA."
);
