const assert = require("node:assert/strict");

const porta = Number(process.env.E5_HTTP_CI_PORT);
assert.ok(
  Number.isInteger(porta) &&
  [3195, 3196].includes(porta),
  "Porta de laboratorio invalida"
);
const base = `http://127.0.0.1:${porta}`;
const modo = process.env.E5_HTTP_CI_MODO;

assert.ok(
  ["guard-ligado", "guard-desligado"].includes(modo),
  "Modo de teste obrigatorio"
);

async function consultar(rota, metodo = "GET") {
  return fetch(base + rota, {
    method: metodo,
    redirect: "manual",
    signal: AbortSignal.timeout(10000)
  });
}

async function executar() {
  let aprovados = 0;

  if (modo === "guard-ligado") {
    const api = await consultar(
      "/api/corporativo/colaboradores"
    );

    assert.equal(api.status, 401);
    console.log("APROVADO: GET sem sessao retorna 401");
    aprovados++;

    const post = await consultar(
      "/api/corporativo/colaboradores",
      "POST"
    );

    assert.equal(post.status, 401);
    console.log("APROVADO: POST sem sessao retorna 401");
    aprovados++;

    const pagina = await consultar("/painel");

    assert.equal(pagina.status, 307);
    assert.ok(
      new URL(
        pagina.headers.get("location"),
        base
      ).pathname === "/login"
    );

    console.log("APROVADO: pagina redireciona ao login");
    aprovados++;
  } else {
    const api = await consultar(
      "/api/corporativo/colaboradores"
    );

    assert.equal(api.status, 403);

    const corpo = await api.json();

    assert.equal(typeof corpo.erro, "string");
    assert.equal(
      api.headers.get("cache-control"),
      "no-store"
    );

    console.log("APROVADO: handler bloqueia com guard desligado");
    aprovados++;
  }

  console.log(
    `RESULTADO: ${aprovados} verificacoes HTTP aprovadas`
  );
}

executar().catch(erro => {
  console.error("FALHA:", erro.message);
  process.exitCode = 1;
});
