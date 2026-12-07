"use strict";

const assert = require("node:assert/strict");

const {
  exigirConfiguracaoPiloto,
} = require(
  "./importacoes/configuracao-postgresql-piloto.cjs"
);

// Dados exclusivamente ficticios.
// Nenhuma conexao PostgreSQL sera criada.

const base = Object.freeze({
  EXCELENCIA_NOTAS_AMBIENTE: "piloto",
  EXCELENCIA_NOTAS_PILOTO_ENABLED: "true",
  EXCELENCIA_AUTH_GUARD_ENABLED: "true",
  EXCELENCIA_IMPORTACOES_NOTAS_PREPARACAO_ENABLED: "true",
  EXCELENCIA_IMPORTACOES_NOTAS_CONFIRMACAO_ENABLED: "true",
  EXCELENCIA_PILOTO_PG_HOST: "postgres.piloto.example",
  EXCELENCIA_PILOTO_PG_IP: "192.0.2.10",
  EXCELENCIA_PILOTO_PG_CA:
    "-----BEGIN CERTIFICATE-----\\nFICTICIO\\n-----END CERTIFICATE-----",

  EXCELENCIA_PILOTO_PG_DATABASE: "excelencia5_piloto",
  EXCELENCIA_PILOTO_PG_PORT: "5432",
  EXCELENCIA_PILOTO_PG_PREPARADOR_PASSWORD: "a".repeat(64),
  EXCELENCIA_PILOTO_PG_CONFIRMADOR_PASSWORD: "b".repeat(64),
});

let aprovados = 0;

function teste(nome, executar) {
  executar();
  aprovados++;
  console.log("APROVADO: " + nome);
}

function negar(env, finalidade = "confirmacao") {
  assert.throws(
    () => exigirConfiguracaoPiloto(env, finalidade),
    {
      message:
        "Configuracao PostgreSQL piloto indisponivel.",
    }
  );
}

teste("Configuracao ausente bloqueada", () => {
  negar({});
  negar(null);
});

teste("Ambientes diferentes do piloto bloqueados", () => {
  for (const ambiente of [
    "producao", "ci", "local", "", undefined
  ]) {
    negar({
      ...base,
      EXCELENCIA_NOTAS_AMBIENTE: ambiente,
    });
  }
});

teste("Ativacao explicita obrigatoria", () => {
  negar({
    ...base,
    EXCELENCIA_NOTAS_PILOTO_ENABLED: "false",
  });
});

teste("Autenticacao e preparacao obrigatorias", () => {
  for (const flag of [
    "EXCELENCIA_AUTH_GUARD_ENABLED",
    "EXCELENCIA_IMPORTACOES_NOTAS_PREPARACAO_ENABLED",
  ]) {
    negar({ ...base, [flag]: "false" });
    negar({ ...base, [flag]: undefined });
  }
});

teste("Confirmacao possui habilitacao independente", () => {
  const ambiente = {
    ...base,
    EXCELENCIA_IMPORTACOES_NOTAS_CONFIRMACAO_ENABLED: "false",
  };

  negar(ambiente);

  assert.equal(
    exigirConfiguracaoPiloto(
      ambiente, "preparacao"
    ).user,
    "excelencia_preparador_login_piloto"
  );
});

teste("Configuracao CI nao pode habilitar piloto", () => {
  for (const [flag, valor] of Object.entries({
    GITHUB_ACTIONS: "true",
    CI: "true",
    GITHUB_RUN_ID: "123",
    EXCELENCIA_NOTAS_TESTE_FICTICIO: "1",
    EXCELENCIA_NOTAS_PERSISTENCIA_CI: "true",
    EXCELENCIA_NOTAS_CONFIRMACAO_CI: "true",
  })) {
    negar({ ...base, [flag]: valor });
  }
});

teste("Credenciais privilegiadas e URL generica bloqueadas", () => {
  negar({
    ...base,
    SUPABASE_SERVICE_ROLE_KEY: "credencial-ficticia",
  });

  negar({
    ...base,
    DATABASE_URL: "postgresql://ficticio",
  });
});

teste("Banco piloto deve ser explicitamente identificado", () => {
  for (const banco of [
    "postgres",
    "excelencia5_homologacao",
    "excelencia5_producao",
    "",
    undefined,
  ]) {
    negar({
      ...base,
      EXCELENCIA_PILOTO_PG_DATABASE: banco,
    });
  }
});

teste("Destinos invalidos bloqueados", () => {
  for (const host of [
    "localhost",
    "127.0.0.1",
    "192.168.0.10",
    "::1",
    "https://postgres.example",
    "usuario@postgres.example",
    "postgres.example:5432",
    "postgres.example/path",
    "postgres.example ",
    "postgres..example",
    "postgres.localhost",
    "",
    undefined,
  ]) {
    negar({
      ...base,
      EXCELENCIA_PILOTO_PG_HOST: host,
    });
  }
});

teste("Portas alternativas bloqueadas", () => {
  for (const porta of [
    "54321", "6543", "", undefined, 5432
  ]) {
    negar({
      ...base,
      EXCELENCIA_PILOTO_PG_PORT: porta,
    });
  }
});

teste("Credenciais ausentes ou invalidas bloqueadas", () => {
  for (const campo of [
    "EXCELENCIA_PILOTO_PG_PREPARADOR_PASSWORD",
    "EXCELENCIA_PILOTO_PG_CONFIRMADOR_PASSWORD",
  ]) {
    for (const valor of [
      undefined, "", "senha", "z".repeat(64)
    ]) {
      negar({ ...base, [campo]: valor });
    }
  }
});

teste("Credenciais compartilhadas bloqueadas", () => {
  negar({
    ...base,
    EXCELENCIA_PILOTO_PG_CONFIRMADOR_PASSWORD:
      base.EXCELENCIA_PILOTO_PG_PREPARADOR_PASSWORD,
  });
});

teste("Identidades fixas e independentes", () => {
  const preparacao =
    exigirConfiguracaoPiloto(base, "preparacao");

  const confirmacao =
    exigirConfiguracaoPiloto(base, "confirmacao");

  assert.equal(
    preparacao.user,
    "excelencia_preparador_login_piloto"
  );

  assert.equal(
    confirmacao.user,
    "excelencia_confirmador_login_piloto"
  );

  assert.notEqual(
    preparacao.password,
    confirmacao.password
  );

  assert.equal(
    preparacao.password,
    base.EXCELENCIA_PILOTO_PG_PREPARADOR_PASSWORD
  );

  assert.equal(
    confirmacao.password,
    base.EXCELENCIA_PILOTO_PG_CONFIRMADOR_PASSWORD
  );
});

teste("TLS obrigatorio e certificado verificado", () => {
  for (const finalidade of [
    "preparacao", "confirmacao"
  ]) {
    const config = exigirConfiguracaoPiloto(
      base, finalidade
    );

    assert.equal(
      config.ssl.rejectUnauthorized,
      true
    );

    assert.equal(
      config.ssl.servername,
      base.EXCELENCIA_PILOTO_PG_HOST
    );

    assert.equal(
      config.database,
      "excelencia5_piloto"
    );
  }
});

teste("Configuracao possui limites e e imutavel", () => {
  const config =
    exigirConfiguracaoPiloto(base, "confirmacao");

  assert.equal(config.max, 1);
  assert.equal(config.connectionTimeoutMillis, 5000);
  assert.equal(config.statement_timeout, 15000);
  assert.equal(config.lock_timeout, 5000);

  assert.ok(Object.isFrozen(config));
  assert.ok(Object.isFrozen(config.ssl));

  assert.throws(() => {
    config.user = "postgres";
  });
});

teste("Finalidades desconhecidas bloqueadas", () => {
  for (const finalidade of [
    "administrador",
    "postgres",
    "__proto__",
    "constructor",
    "",
    undefined,
  ]) {
    assert.throws(
      () => exigirConfiguracaoPiloto(base, finalidade)
    );
  }
});

teste("Erros nao revelam credenciais", () => {
  const segredo = "SEGREDO-FICTICIO";

  assert.throws(
    () => exigirConfiguracaoPiloto({
      ...base,
      EXCELENCIA_PILOTO_PG_CONFIRMADOR_PASSWORD: segredo,
    }, "confirmacao"),
    erro => !erro.message.includes(segredo)
  );
});

console.log(
  "\n" + aprovados +
  " testes da configuracao piloto aprovados."
);

console.log(
  "NENHUMA CONEXAO OU CREDENCIAL REAL UTILIZADA."
);
