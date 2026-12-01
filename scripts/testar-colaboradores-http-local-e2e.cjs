"use strict";

// E2E HTTP de colaboradores: Next.js + SSR + GoTrue + RLS.
// Exclusivo do GitHub Actions com Supabase local descartavel.

const assert = require("node:assert/strict");
const fs = require("node:fs");

assert.equal(process.env.GITHUB_ACTIONS, "true");
assert.equal(process.env.CI, "true");
assert.equal(process.env.E5_E2E_LOCAL_ONLY, "true");

assert.equal(
  process.env.SUPABASE_URL,
  "http://127.0.0.1:54321"
);

assert.equal(
  process.env.EXCELENCIA_AUTH_GUARD_ENABLED,
  "true"
);

assert.ok(
  !process.env.SUPABASE_PROJECT_REF,
  "Nao utilizar projeto Supabase Cloud"
);

const origem = "http://127.0.0.1:3196";
const rota = "/api/corporativo/colaboradores";

const fixturePath =
  "/tmp/e5-colaboradores-http-fixture.json";

const stat = fs.statSync(fixturePath);

assert.equal(
  stat.mode & 0o077,
  0,
  "Fixture nao deve permitir acesso a grupo/outros"
);

const fixture = JSON.parse(
  fs.readFileSync(fixturePath, "utf8")
);

const { usuarios, senha, ids } = fixture;

for (const papel of [
  "adminA",
  "adminB",
  "semPermissao",
  "inativo"
]) {
  assert.ok(usuarios[papel]?.email);
  assert.ok(usuarios[papel]?.id);
}

assert.ok(senha);
assert.ok(ids.colaboradorA);
assert.ok(ids.colaboradorB);

async function login(papel) {
  const usuario = usuarios[papel];

  const resposta = await fetch(
    origem + "/api/ci-login",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: origem
      },
      body: JSON.stringify({
        email: usuario.email,
        password: senha
      }),
      redirect: "manual",
      signal: AbortSignal.timeout(20000)
    }
  );

  if (resposta.status !== 200) {
    let categoria = "resposta_nao_identificada";

    try {
      const dados = await resposta.json();

      if (dados?.erro === "Autenticação necessária.") {
        categoria = "bloqueio_do_proxy";
      } else if (dados?.erro === "Credenciais inválidas") {
        categoria = "falha_no_handler_de_login";
      } else if (dados?.erro === "Recurso indisponível") {
        categoria = "ambiente_local_nao_reconhecido";
      } else if (dados?.erro === "Dados inválidos") {
        categoria = "dados_de_login_rejeitados";
      }
    } catch {
      categoria = "resposta_nao_json";
    }

    console.error(
      "DIAGNOSTICO LOGIN HTTP:",
      papel,
      "status=" + resposta.status,
      "categoria=" + categoria
    );
  }

  assert.equal(
    resposta.status,
    200,
    "Login HTTP deve funcionar para " + papel
  );

  const cookies = resposta.headers.getSetCookie();

  assert.ok(
    cookies.length > 0,
    "Login SSR deve emitir cookies: " + papel
  );

  const cabecalho = cookies
    .map(cookie => cookie.split(";")[0])
    .join("; ");

  assert.ok(
    cabecalho.includes("auth-token"),
    "Cookie Supabase SSR ausente: " + papel
  );

  return cabecalho;
}

async function consultar(cookies, metodo = "GET") {
  const headers = {
    origin: origem,
    accept: "application/json"
  };

  if (cookies) {
    headers.cookie = cookies;
  }

  const resposta = await fetch(
    origem + rota,
    {
      method: metodo,
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(20000)
    }
  );

  const tipo = resposta.headers.get("content-type") || "";

  assert.ok(
    tipo.includes("application/json"),
    `Resposta nao JSON: ${metodo} ${resposta.status}`
  );

  const corpo = await resposta.json();

  return {
    status: resposta.status,
    corpo
  };
}

function conferirIds(resultado, esperados, descricao) {
  assert.equal(
    resultado.status,
    200,
    descricao + ": HTTP 200 esperado"
  );

  assert.ok(
    Array.isArray(resultado.corpo.colaboradores),
    descricao + ": lista ausente"
  );

  const colaboradores = resultado.corpo.colaboradores;

  const encontrados = colaboradores
    .map(item => item.id)
    .sort();

  assert.deepEqual(
    encontrados,
    [...esperados].sort(),
    descricao + ": colaboradores inesperados"
  );

  return colaboradores;
}

async function executar() {
  console.log(
    "INICIO: HTTP Next + Supabase Auth + permissoes + RLS"
  );

  const anonimo = await consultar(null);

  assert.equal(
    anonimo.status,
    401,
    "Sem sessao deve retornar 401"
  );

  assert.ok(
    !anonimo.corpo.colaboradores,
    "Nao expor colaboradores sem autenticacao"
  );

  console.log("APROVADO: anonimo bloqueado HTTP 401");

  const cookies = {};

  for (const papel of [
    "adminA",
    "adminB",
    "semPermissao",
    "inativo"
  ]) {
    cookies[papel] = await login(papel);
  }

  console.log(
    "APROVADO: quatro logins reais com cookies SSR"
  );

  const respostaA = await consultar(cookies.adminA);

  const colaboradoresA = conferirIds(
    respostaA,
    [ids.colaboradorA],
    "Administrador A"
  );

  assert.ok(
    colaboradoresA.every(
      item => item.filial_id === ids.filialA
    )
  );

  console.log(
    "APROVADO: HTTP 200 administrador A, somente filial A"
  );

  const respostaB = await consultar(cookies.adminB);

  const colaboradoresB = conferirIds(
    respostaB,
    [ids.colaboradorB],
    "Administrador B"
  );

  assert.ok(
    colaboradoresB.every(
      item => item.filial_id === ids.filialB
    )
  );

  console.log(
    "APROVADO: HTTP 200 administrador B, somente filial B"
  );

  const semPermissao = await consultar(
    cookies.semPermissao
  );

  assert.equal(
    semPermissao.status,
    403,
    "Usuario sem permissao deve receber 403"
  );

  assert.ok(
    !semPermissao.corpo.colaboradores
  );

  console.log(
    "APROVADO: usuario sem permissao bloqueado HTTP 403"
  );

  const inativo = await consultar(cookies.inativo);

  assert.equal(
    inativo.status,
    403,
    "Perfil inativo deve receber 403"
  );

  assert.ok(
    !inativo.corpo.colaboradores
  );

  console.log(
    "APROVADO: perfil inativo bloqueado HTTP 403"
  );

  const post = await consultar(
    cookies.adminA,
    "POST"
  );

  assert.equal(
    post.status,
    403,
    "Metodo POST nao permitido"
  );

  assert.ok(
    !post.corpo.colaboradores
  );

  console.log(
    "APROVADO: metodo POST nao autorizado HTTP 403"
  );

  console.log(
    "RESULTADO: E2E HTTP + Auth + permissoes + RLS aprovado"
  );
}

executar().catch(error => {
  console.error(
    "FALHA E2E HTTP:",
    error.message
  );

  process.exitCode = 1;
});
