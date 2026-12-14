"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { test } = require("node:test");

const ler = arquivo =>
  fs.readFileSync(arquivo, "utf8");

const menu = ler(
  "src/components/Navegacao.tsx"
);

const login = ler(
  "src/components/FormularioLoginSupabase.tsx"
);

const configuracoes = ler(
  "src/app/configuracoes/page.tsx"
);

const proxy = ler("src/proxy.ts");

test("Menu possui exatamente sete modulos", () => {

  const bloco = menu.match(
    /const itens: ItemMenu\[\] = \[([\s\S]*?)\];/
  );

  assert.ok(bloco);

  const rotas = Array.from(
    bloco[1].matchAll(/url: "([^"]+)"/g),
    x => x[1]
  );

  assert.deepEqual(rotas, [
    "/visao-geral",
    "/ranking",
    "/pendencias",
    "/importacoes",
    "/rh0034",
    "/ajustes-notas",
    "/configuracoes"
  ]);

});

test("Permissoes individuais continuam obrigatorias", () => {

  assert.ok(
    menu.includes("sessaoAtual.permissoes.includes(")
  );

  assert.ok(
    menu.includes("sessaoAtual.administrador === true")
  );

});

test("Entrada nao anuncia mais portal do motorista", () => {

  assert.ok(
    !ler("src/app/page.tsx")
      .includes("<CardAcesso motorista")
  );

  assert.ok(
    !ler("src/app/login/page.tsx")
      .includes('href="/motorista"')
  );

});

test("Diagnostico integrado em Configuracoes", () => {

  assert.ok(
    configuracoes.includes(
      'id:"diagnostico",nome:"Diagnóstico do sistema"'
    )
  );

  assert.ok(
    configuracoes.includes(
      'window.location.hash === "#diagnostico"'
    )
  );

  assert.ok(
    configuracoes.includes(
      'aba==="diagnostico"'
    )
  );

  assert.ok(
    configuracoes.includes(
      "O monitoramento operacional ainda não está conectado."
    )
  );

});

test("Consulta operacional de usuarios preservada", () => {

  assert.ok(
    configuracoes.includes(
      'aba==="usuarios"&&<UsuariosOperacionais/>'
    )
  );

});

test("Login nao renderiza botao manual intermediario", () => {

  assert.ok(
    login.includes(
      "if (usuario && !redirecionando)"
    )
  );

  assert.ok(
    !login.includes("href={destino[1]}")
  );

  assert.ok(
    login.includes(
      "window.location.replace(rotaAutorizada)"
    )
  );

});

test("Formulario permanece bloqueado durante redirecionamento", () => {

  assert.ok(
    login.includes(
      "ocupado || redirecionando"
    )
  );

  assert.equal(
    Array.from(
      login.matchAll(/disabled=\{entradaBloqueada\}/g)
    ).length,
    3
  );

});

const inicio = proxy.indexOf(
  "  const caminhoNormalizado =",
  proxy.indexOf("async function proxyPiloto")
);

const fim = proxy.indexOf(
  "  // Excecoes restritas aos handlers auditados.",
  inicio
);

assert.ok(inicio >= 0 && fim > inicio);

const trecho = proxy.slice(inicio, fim);

function testarBloqueio(caminho) {

  return vm.runInNewContext(
    "(function(){" + trecho + "})()",
    {
      caminho,
      request: {},
      acessoCorporativoNegado: () => 403
    }
  );

}

for (const rota of [

  "/motorista",
  "/motorista/",
  "/motorista/sw.js",
  "/motorista/manifest.webmanifest",
  "/motorista/pwa-192.png",
  "/diagnostico",
  "/diagnostico/",
  "/diagnostico/testes"

]) {

  test("Rota retirada bloqueada: " + rota, () => {

    assert.equal(
      testarBloqueio(rota),
      403
    );

  });

}

for (const rota of [

  "/login",
  "/visao-geral",
  "/ranking",
  "/pendencias",
  "/importacoes",
  "/rh0034",
  "/ajustes-notas",
  "/configuracoes",
  "/api/administracao/usuarios",
  "/api/auth/piloto/login",
  "/api/importacoes/notas/previa"

]) {

  test("Bloqueio novo nao interfere em: " + rota, () => {

    assert.equal(
      testarBloqueio(rota),
      undefined
    );

  });

}
