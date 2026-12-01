const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

const fonte = fs.readFileSync(
  "src/lib/supabase/confirmar-token-auth.ts", "utf8"
);

const compilado = ts.transpileModule(fonte, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022
  }
});

const modulo = { exports: {} };

vm.runInNewContext(compilado.outputText, {
  module: modulo,
  exports: modulo.exports
});

const { confirmarTokenAuth } = modulo.exports;

const link = {
  ok: true,
  tipo: "recovery",
  tokenHash: "TOKEN_FICTICIO"
};

function criarCliente({
  erroToken = null,
  erroUsuario = null,
  usuario = { id: "usuario-laboratorio" },
  falha = false
} = {}) {
  const chamadas = [];

  const cliente = {
    auth: {
      async verifyOtp(parametros) {
        chamadas.push(["verifyOtp", parametros]);
        if (falha) throw new Error("Falha simulada");
        return { error: erroToken };
      },
      async getUser() {
        chamadas.push(["getUser"]);
        return {
          data: { user: usuario },
          error: erroUsuario
        };
      }
    }
  };

  return { cliente, chamadas };
}

test("token valido e usuario confirmado", async () => {
  const { cliente, chamadas } = criarCliente();
  const resultado = await confirmarTokenAuth(cliente, link);

  assert.equal(resultado.ok, true);
  assert.equal(resultado.usuarioId, "usuario-laboratorio");
  assert.equal(chamadas.length, 2);
  assert.equal(chamadas[0][0], "verifyOtp");
  assert.equal(chamadas[0][1].token_hash, "TOKEN_FICTICIO");
  assert.equal(chamadas[0][1].type, "recovery");
  assert.equal(chamadas[1][0], "getUser");
});

test("link invalido nao consulta Supabase", async () => {
  const { cliente, chamadas } = criarCliente();

  const resultado = await confirmarTokenAuth(cliente, {
    ok: false,
    motivo: "URL invalida"
  });

  assert.equal(resultado.ok, false);
  assert.equal(resultado.motivo, "link");
  assert.equal(chamadas.length, 0);
});

test("token rejeitado impede getUser", async () => {
  const { cliente, chamadas } = criarCliente({
    erroToken: new Error("Token expirado")
  });

  const resultado = await confirmarTokenAuth(cliente, link);

  assert.equal(resultado.motivo, "token");
  assert.equal(chamadas.length, 1);
});

test("usuario ausente bloqueia confirmacao", async () => {
  const { cliente } = criarCliente({ usuario: null });
  const resultado = await confirmarTokenAuth(cliente, link);

  assert.equal(resultado.motivo, "sessao");
});

test("erro de identidade bloqueia confirmacao", async () => {
  const { cliente } = criarCliente({
    erroUsuario: new Error("Sessao invalida")
  });

  const resultado = await confirmarTokenAuth(cliente, link);
  assert.equal(resultado.motivo, "sessao");
});

test("falha de conexao nao libera acesso", async () => {
  const { cliente } = criarCliente({ falha: true });
  const resultado = await confirmarTokenAuth(cliente, link);

  assert.equal(resultado.motivo, "conexao");
});

test("convite usa o tipo correto", async () => {
  const { cliente, chamadas } = criarCliente();

  const resultado = await confirmarTokenAuth(cliente, {
    ok: true,
    tipo: "invite",
    tokenHash: "CONVITE_FICTICIO"
  });

  assert.equal(resultado.ok, true);
  assert.equal(chamadas[0][1].type, "invite");
});
