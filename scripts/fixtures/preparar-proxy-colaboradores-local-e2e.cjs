"use strict";

// Adaptador descartavel do proxy para E2E Supabase local.
// Executar somente no runner GitHub Actions.
// Altera apenas src/proxy.ts, nunca o modelo versionado.

const assert = require("node:assert/strict");
const fs = require("node:fs");

assert.equal(
  process.env.GITHUB_ACTIONS,
  "true",
  "Exige runner GitHub Actions"
);

assert.equal(
  process.env.CI,
  "true",
  "Exige ambiente CI"
);

assert.equal(
  process.env.E5_E2E_LOCAL_ONLY,
  "true",
  "Exige modo E2E local"
);

assert.equal(
  process.env.SUPABASE_URL,
  "http://127.0.0.1:54321"
);

assert.ok(
  process.env.SUPABASE_ANON_KEY,
  "Chave anonima local obrigatoria"
);

assert.equal(
  process.env.SUPABASE_PUBLISHABLE_KEY,
  process.env.SUPABASE_ANON_KEY
);

assert.ok(
  !process.env.SUPABASE_PROJECT_REF,
  "Projeto Cloud proibido"
);

const caminho = "src/proxy.ts";

assert.ok(
  fs.existsSync(caminho),
  "Proxy temporario nao instalado"
);

let codigo = fs.readFileSync(caminho, "utf8");

function substituirExatamente(antigo, novo, descricao) {
  const ocorrencias = codigo.split(antigo).length - 1;

  assert.equal(
    ocorrencias,
    1,
    "Contrato inesperado: " + descricao
  );

  codigo = codigo.replace(antigo, novo);
}

// Apenas a URL e a chave do Supabase local descartavel.
substituirExatamente(
  '  if (!url || !chave?.startsWith("sb_publishable_")) return null;',
  `  const localCi =
    process.env.GITHUB_ACTIONS === "true" &&
    process.env.CI === "true" &&
    process.env.E5_E2E_LOCAL_ONLY === "true" &&
    url === "http://127.0.0.1:54321" &&
    Boolean(chave) &&
    chave === process.env.SUPABASE_ANON_KEY;

  if (!url || !chave || (!chave.startsWith("sb_publishable_") && !localCi)) {
    return null;
  }`,
  "validacao da chave"
);

substituirExatamente(
  '    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;',
  `    if (
      (parsed.protocol !== "https:" && !localCi) ||
      parsed.username ||
      parsed.password
    ) return null;`,
  "validacao HTTPS"
);

// Liberar exclusivamente o endpoint ficticio de login do CI.
// A propria rota possui validacao adicional do ambiente local.
substituirExatamente(
  '  const config = configuracaoValida();',
  `  if (
    process.env.GITHUB_ACTIONS === "true" &&
    process.env.CI === "true" &&
    process.env.E5_E2E_LOCAL_ONLY === "true" &&
    process.env.SUPABASE_URL === "http://127.0.0.1:54321" &&
    request.headers.get("host") === "127.0.0.1:3196" &&
    request.nextUrl.pathname === "/api/ci-login" &&
    request.method === "POST"
  ) {
    return NextResponse.next({ request });
  }

  const config = configuracaoValida();`,
  "excecao temporaria de login"
);

// Confirmar que o modelo corporativo original continua intacto.
const modelo = fs.readFileSync(
  "src/server/proxy-autorizacao-piloto.ts",
  "utf8"
);

assert.notEqual(
  codigo,
  modelo,
  "O proxy temporario deveria conter adaptacoes"
);

assert.ok(
  !modelo.includes("request.nextUrl.pathname === \"/api/ci-login\""),
  "Modelo versionado contem excecao de login"
);

fs.writeFileSync(caminho, codigo, "utf8");

console.log(
  "APROVADO: proxy temporario adaptado exclusivamente para E2E local"
);
