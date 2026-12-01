const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const modelo =
  "src/server/templates/colaboradores-corporativo-route.ts";
const rota =
  "src/app/api/corporativo/colaboradores/route.ts";

test("template Node possui configuracao explicita", () => {
  const fonte = fs.readFileSync(modelo, "utf8");

  assert.match(fonte, /export const runtime = "nodejs"/);
  assert.match(fonte, /export const dynamic = "force-dynamic"/);
  assert.match(
    fonte,
    /export \{ GET \} from "@\/server\/rota-colaboradores-corporativo"/
  );
  assert.doesNotMatch(fonte, /export \{[^}]*POST/);
});

test("rota HTTP corporativa permanece desinstalada", () => {
  assert.equal(fs.existsSync(rota), false);
  assert.equal(fs.existsSync("src/proxy.ts"), false);
});

test("exportacao estatica permanece condicional", () => {
  const config = fs.readFileSync("next.config.ts", "utf8");

  assert.match(
    config,
    /NEXT_PUBLIC_DEPLOY_TARGET === "github-pages"/
  );
  assert.match(config, /output: "export"/);
});

test("handler mantem bloqueio de autenticacao", () => {
  const fonte = fs.readFileSync(
    "src/server/rota-colaboradores-corporativo.ts",
    "utf8"
  );

  assert.match(
    fonte,
    /EXCELENCIA_AUTH_GUARD_ENABLED/
  );
  assert.match(fonte, /verificarUsuarioSupabase/);
  assert.match(fonte, /obterContextoCorporativo/);
  assert.match(fonte, /possuiPermissaoCorporativa/);
  assert.match(fonte, /filiaisPermitidas/);
  assert.match(fonte, /Cache-Control/);
});
