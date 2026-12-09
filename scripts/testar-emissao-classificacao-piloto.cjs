"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { randomBytes } = require("node:crypto");

const {
  obterChaveClassificacaoPiloto: obter
} = require(
  "./rh0034/configuracao-classificacao-piloto.cjs"
);

const chave =
  randomBytes(32).toString("hex");

const env = Object.freeze({

  EXCELENCIA_NOTAS_AMBIENTE: "piloto",

  EXCELENCIA_NOTAS_PILOTO_ENABLED: "true",

  EXCELENCIA_AUTH_GUARD_ENABLED: "true",

  EXCELENCIA_RH0034_HTTP_PILOTO_ENABLED: "true",

  EXCELENCIA_RH0034_CLASSIFICACAO_PREVIA_ENABLED:
    "true",

  EXCELENCIA_RH0034_CLASSIFICACAO_VINCULO_LAB:
    "true",

  EXCELENCIA_RH0034_CONFIRMACAO_ENABLED:
    "false",

  EXCELENCIA_RH0034_CLASSIFICACAO_CHAVE:
    chave

});

let total = 0;

function teste(nome, executar) {

  executar();

  total++;

  console.log(
    `APROVADO [${total}]: ${nome}`
  );

}

teste("Configuracao valida", () => {

  assert.equal(obter(env), chave);

});

teste("Configuracao ausente bloqueada", () => {

  assert.throws(() => obter({}));

});

const invalidos = [

  [
    "Ambiente corporativo",
    { EXCELENCIA_NOTAS_AMBIENTE: "corporativo" }
  ],

  [
    "Piloto desabilitado",
    { EXCELENCIA_NOTAS_PILOTO_ENABLED: "false" }
  ],

  [
    "Auth desabilitado",
    { EXCELENCIA_AUTH_GUARD_ENABLED: "false" }
  ],

  [
    "RH0034 desabilitado",
    {
      EXCELENCIA_RH0034_HTTP_PILOTO_ENABLED:
        "false"
    }
  ],

  [
    "Previa desabilitada",
    {
      EXCELENCIA_RH0034_CLASSIFICACAO_PREVIA_ENABLED:
        "false"
    }
  ],

  [
    "Flag de vinculo ausente",
    {
      EXCELENCIA_RH0034_CLASSIFICACAO_VINCULO_LAB:
        undefined
    }
  ],

  [
    "Confirmacao corporativa habilitada",
    {
      EXCELENCIA_RH0034_CONFIRMACAO_ENABLED:
        "true"
    }
  ],

  [
    "GitHub Pages",
    {
      NEXT_PUBLIC_DEPLOY_TARGET:
        "github-pages"
    }
  ],

  ["CI", { CI: "true" }],

  [
    "GitHub Actions",
    { GITHUB_ACTIONS: "true" }
  ],

  [
    "Execucao remota",
    { GITHUB_RUN_ID: "123" }
  ],

  [
    "Credencial externa",
    { SUPABASE_SERVICE_ROLE_KEY: "ficticia" }
  ],

  [
    "Banco externo",
    { DATABASE_URL: "ficticio" }
  ],

  [
    "TLS desabilitado",
    { NODE_TLS_REJECT_UNAUTHORIZED: "0" }
  ],

  [
    "Chave ausente",
    {
      EXCELENCIA_RH0034_CLASSIFICACAO_CHAVE:
        undefined
    }
  ],

  [
    "Chave curta",
    {
      EXCELENCIA_RH0034_CLASSIFICACAO_CHAVE:
        "1234"
    }
  ],

  [
    "Chave trivial",
    {
      EXCELENCIA_RH0034_CLASSIFICACAO_CHAVE:
        "0".repeat(64)
    }
  ],

  [
    "Chave compartilhada",
    {
      EXCELENCIA_PILOTO_PG_RH0034_PASSWORD:
        chave
    }
  ],

  [
    "Chave publica indevida",
    {
      NEXT_PUBLIC_CLASSIFICACAO_CHAVE:
        chave
    }
  ]

];

for (const [nome, alteracoes] of invalidos) {

  teste(nome, () => {

    assert.throws(() =>
      obter({ ...env, ...alteracoes })
    );

  });

}

const rota = fs.readFileSync(
  path.join(
    __dirname,
    "../src/app/api/rh0034/classificar/route.ts"
  ),
  "utf8"
);

teste("Rota permanece exclusiva do servidor", () => {

  assert.match(
    rota,
    /import "server-only"/
  );

});

teste("Origem validada", () => {

  assert.match(
    rota,
    /origemPilotoValida\(request\)/
  );

});

teste("Emissao posterior a reautorizacao", () => {

  const reautorizacao = rota.indexOf(
    "const atualizado ="
  );

  const emissao = rota.indexOf(
    "emitirComprovanteClassificacao({"
  );

  assert.ok(reautorizacao >= 0);

  assert.ok(emissao > reautorizacao);

});

teste("Identidade obtida do servidor", () => {

  assert.match(
    rota,
    /usuarioId: atualizado\.usuarioId/
  );

});

teste("Filial obtida do cadastro", () => {

  assert.match(
    rota,
    /filialId: colaborador\.filial_id/
  );

});

teste("Previa permanece sem gravacao", () => {

  assert.match(
    rota,
    /estado: "revisada_sem_persistencia"/
  );

  assert.match(
    rota,
    /podeConfirmar: false/
  );

  assert.match(
    rota,
    /gravacaoExecutada: false/
  );

});

teste("Previa nao chama gateway persistente", () => {

  assert.doesNotMatch(
    rota,
    /confirmarClassificacaoInicialPiloto/
  );

  assert.doesNotMatch(
    rota,
    /encerrarClassificacaoInicialPiloto/
  );

});

teste("Emissao condicionada a flag dedicada", () => {

  assert.match(
    rota,
    /process\.env\.EXCELENCIA_RH0034_CLASSIFICACAO_VINCULO_LAB\s*=== "true"/
  );

});

assert.equal(total, 29);

console.log(
  `TOTAL DE TESTES DE EMISSAO: ${total}`
);

console.log(
  "SEM CONEXAO REAL COM AUTH OU POSTGRESQL."
);
