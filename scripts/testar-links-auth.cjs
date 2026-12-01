const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

const fonte = fs.readFileSync(
  "src/lib/supabase/validar-link-auth.ts", "utf8"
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
  exports: modulo.exports,
  URL
});

const { validarLinkAuth } = modulo.exports;
const base = "https://lab.example/auth/confirm";

test("aceita convite com token", () => {
  const resultado = validarLinkAuth(base + "?type=invite&token_hash=abc123");
  assert.equal(resultado.ok, true);
  assert.equal(resultado.tipo, "invite");
  assert.equal(resultado.tokenHash, "abc123");
});

test("aceita recuperacao com token", () => {
  const resultado = validarLinkAuth(base + "?type=recovery&token_hash=xyz");
  assert.equal(resultado.ok, true);
  assert.equal(resultado.tipo, "recovery");
});

for (const [descricao, endereco] of [
  ["sem token", base + "?type=recovery"],
  ["sem tipo", base + "?token_hash=abc"],
  ["tipo inesperado", base + "?type=signup&token_hash=abc"],
  ["token duplicado", base + "?type=invite&token_hash=a&token_hash=b"],
  ["tipo duplicado", base + "?type=invite&type=recovery&token_hash=a"],
  ["fragmento", base + "?type=invite&token_hash=a#access_token=xyz"],
  ["codigo PKCE", base + "?code=abc"],
  ["rota incorreta", "https://lab.example/login?type=invite&token_hash=a"],
  ["URL malformada", "nao-e-uma-url"],
  ["token vazio", base + "?type=invite&token_hash="],
  ["token longo", base + "?type=invite&token_hash=" + "x".repeat(2049)]
]) {
  test("rejeita " + descricao, () => {
    assert.equal(validarLinkAuth(endereco).ok, false);
  });
}
