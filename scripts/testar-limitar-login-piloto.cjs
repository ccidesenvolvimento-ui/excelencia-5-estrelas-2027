"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  criarLimitadorLogin,
} = require("./importacoes/limitar-login-piloto.cjs");

let total = 0;

function testar(nome, fn) {
  fn();
  total += 1;
  console.log("APROVADO:", nome);
}

function ambiente(opcoes = {}) {
  let tempo = 0;

  return {
    limite: criarLimitadorLogin({
      ...opcoes,
      agora: () => tempo,
    }),
    avancar(ms) {
      tempo += ms;
    },
  };
}

const conta = "teste@example.invalid";

testar("Cinco tentativas permitidas", () => {
  const { limite } = ambiente();

  for (let i = 0; i < 5; i++) {
    assert.equal(
      limite.verificar(conta).permitido, true
    );
  }
});

testar("Sexta tentativa bloqueada", () => {
  const { limite } = ambiente();

  for (let i = 0; i < 5; i++) {
    limite.verificar(conta);
  }

  const r = limite.verificar(conta);

  assert.equal(r.permitido, false);
  assert.equal(r.motivo, "conta");
  assert.equal(r.tentarNovamenteEm, 300);
});

testar("Normalizacao de email", () => {
  const { limite } = ambiente({
    limiteConta: 1,
  });

  assert.equal(
    limite.verificar(" Teste@Example.Invalid ").permitido,
    true
  );

  assert.equal(
    limite.verificar(conta).permitido,
    false
  );
});

testar("Contas independentes", () => {
  const { limite } = ambiente({
    limiteConta: 1,
  });

  limite.verificar(conta);

  assert.equal(
    limite.verificar("outro@example.invalid").permitido,
    true
  );
});

testar("Bloqueio nao prolongado por recusas", () => {
  const { limite, avancar } = ambiente({
    limiteConta: 1,
  });

  limite.verificar(conta);

  avancar(120000);

  assert.equal(
    limite.verificar(conta).tentarNovamenteEm,
    180
  );

  avancar(179999);

  assert.equal(
    limite.verificar(conta).permitido,
    false
  );

  avancar(1);

  assert.equal(
    limite.verificar(conta).permitido,
    true
  );
});

testar("Limite global entre contas", () => {
  const { limite } = ambiente();

  for (let i = 0; i < 60; i++) {
    assert.equal(
      limite.verificar(`teste${i}@example.invalid`).permitido,
      true
    );
  }

  const r = limite.verificar(conta);

  assert.equal(r.permitido, false);
  assert.equal(r.motivo, "global");
  assert.equal(r.tentarNovamenteEm, 60);
});

testar("Expiracao exata do limite global", () => {
  const { limite, avancar } = ambiente({
    limiteGlobal: 1,
  });

  limite.verificar(conta);

  avancar(59999);

  assert.equal(
    limite.verificar("outro@example.invalid").permitido,
    false
  );

  avancar(1);

  assert.equal(
    limite.verificar("outro@example.invalid").permitido,
    true
  );
});

testar("Capacidade limitada sem expulsar contas ativas", () => {
  const { limite, avancar } = ambiente({
    maxContas: 1,
  });

  limite.verificar(conta);

  const r = limite.verificar("outro@example.invalid");

  assert.equal(r.permitido, false);
  assert.equal(r.motivo, "capacidade");

  avancar(300000);

  assert.equal(
    limite.verificar("outro@example.invalid").permitido,
    true
  );
});

testar("Entradas invalidas nao consomem limite", () => {
  const { limite } = ambiente({
    limiteGlobal: 1,
  });

  for (const email of [
    null,
    "",
    "invalido",
    "a".repeat(255),
  ]) {
    assert.equal(
      limite.verificar(email).invalido,
      true
    );
  }

  assert.equal(
    limite.verificar(conta).permitido,
    true
  );
});

testar("Chamadas consecutivas reservam limite antes do Auth", () => {
  const { limite } = ambiente();

  const resultados = Array.from(
    { length: 30 },
    () => limite.verificar(conta)
  );

  assert.equal(
    resultados.filter(r => r.permitido).length,
    5
  );
});

testar("Recusas nao consomem limite global", () => {
  const { limite } = ambiente({
    limiteConta: 1,
    limiteGlobal: 2,
  });

  limite.verificar(conta);

  for (let i = 0; i < 100; i++) {
    assert.equal(
      limite.verificar(conta).permitido,
      false
    );
  }

  assert.equal(
    limite.verificar("outro@example.invalid").permitido,
    true
  );
});

testar("Configuracao invalida recusada", () => {
  assert.throws(
    () => criarLimitadorLogin({ limiteConta: 0 })
  );

  assert.throws(
    () => criarLimitadorLogin({ maxContas: Infinity })
  );
});

testar("Falha de relogio bloqueia processamento", () => {
  const limite = criarLimitadorLogin({
    agora: () => NaN,
  });

  assert.throws(
    () => limite.verificar(conta)
  );
});

testar("Integracao anterior a autenticacao real", () => {
  const rota = fs.readFileSync(
    path.join(
      __dirname,
      "../src/app/api/auth/piloto/login/route.ts"
    ),
    "utf8"
  );

  const origem = rota.indexOf(
    "if (!origemPilotoValida(request))"
  );

  const credenciais = rota.indexOf(
    "await lerCredenciaisPiloto(request)"
  );

  const limite = rota.indexOf(
    "const limite = verificarLimiteLoginPiloto("
  );

  const auth = rota.indexOf(
    "await iniciarSessaoPiloto(credenciais)"
  );

  assert.ok(origem >= 0);
  assert.ok(origem < credenciais);
  assert.ok(credenciais < limite);
  assert.ok(limite < auth);

  assert.ok(rota.includes('"Retry-After"'));
  assert.ok(rota.includes("429"));
});

console.log();
console.log("TOTAL APROVADO:", total);
