const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

const fonte = fs.readFileSync(
  "src/server/proxy-autorizacao-piloto.ts", "utf8"
);

const codigo = ts.transpileModule(fonte, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022
  }
}).outputText;

const NOME = "sb-lab-auth-token";

async function simular({
  caminho,
  usuario = { id: "usuario-ficticio" }
}) {
  const modulo = { exports: {} };
  const recebidos = new Map();
  const atualizacoes = [];

  class Resposta {
    constructor(corpo, opcoes = {}) {
      this.status = opcoes.status || 200;
      this.body = corpo;
      this.headers = opcoes.headers || {};
      const cookies = new Map();

      this.cookies = {
        set(nome, valor, opcoesCookie) {
          if (typeof nome === "object") {
            const { name, value, ...options } = nome;
            cookies.set(name, { value, options });
          } else {
            cookies.set(nome, {
              value: valor,
              options: opcoesCookie
            });
          }
        },
        get(nome) {
          return cookies.get(nome);
        },
        getAll() {
          return Array.from(cookies, ([name, cookie]) => ({
            name,
            value: cookie.value,
            ...cookie.options
          }));
        }
      };
    }

    static next() {
      return new Resposta(null);
    }

    static redirect(url) {
      const resposta = new Resposta(null, { status: 307 });
      resposta.destino = String(url);
      return resposta;
    }

    static json(body, opcoes) {
      return new Resposta(body, opcoes);
    }
  }

  const dependencias = {
    "next/server": {
      NextResponse: Resposta
    },
    "@/lib/permissoes-rotas": {
      permissaoParaRota(pathname) {
        return pathname === "/painel"
          ? "Visão geral:Visualizar"
          : null;
      }
    },
    "@supabase/ssr": {
      createServerClient(url, key, opcoes) {
        return {
          auth: {
            async getUser() {
              const atualizado = {
                name: NOME,
                value: usuario ? "TOKEN_FICTICIO" : "",
                options: usuario
                  ? { path: "/", httpOnly: true }
                  : { path: "/", maxAge: 0 }
              };

              atualizacoes.push(atualizado);
              opcoes.cookies.setAll([atualizado]);

              return {
                data: { user: usuario },
                error: null
              };
            }
          },
          from() {
            return {
              select() { return this; },
              eq() { return this; },
              async maybeSingle() {
                return { data: null, error: null };
              }
            };
          }
        };
      }
    }
  };

  vm.runInNewContext(codigo, {
    module: modulo,
    exports: modulo.exports,
    URL,
    process: {
      env: {
        EXCELENCIA_AUTH_GUARD_ENABLED: "true",
        SUPABASE_URL: "https://lab.example",
        SUPABASE_PUBLISHABLE_KEY:
          "sb_publishable_chave_ficticia"
      }
    },
    require(nome) {
      if (!Object.hasOwn(dependencias, nome)) {
        throw new Error("Dependencia inesperada: " + nome);
      }
      return dependencias[nome];
    }
  });

  const request = {
    method: "GET",
    nextUrl: {
      pathname: caminho,
      clone() {
        return new URL("http://localhost:3118" + caminho);
      }
    },
    headers: {
      get(nome) {
        return nome === "accept" ? "text/html" : null;
      }
    },
    cookies: {
      getAll() { return []; },
      set(nome, valor) {
        recebidos.set(nome, valor);
      }
    }
  };

  const resposta = await modulo.exports.proxy(request);

  return {
    resposta,
    atualizacoes,
    recebidos
  };
}

test("GET autorizado preserva cookie renovado", async () => {
  const resultado = await simular({
    caminho: "/api/corporativo/colaboradores"
  });

  assert.equal(resultado.resposta.status, 200);
  assert.equal(resultado.atualizacoes.length, 1);
  assert.equal(
    resultado.resposta.cookies.get(NOME)?.value,
    "TOKEN_FICTICIO"
  );
});

test("resposta 403 preserva cookie renovado", async () => {
  const resultado = await simular({
    caminho: "/painel"
  });

  assert.equal(resultado.resposta.status, 403);
  assert.equal(resultado.atualizacoes.length, 1);

  assert.equal(
    resultado.resposta.cookies.get(NOME)?.value,
    "TOKEN_FICTICIO"
  );
});

test("resposta 401 encaminha remocao de cookie", async () => {
  const resultado = await simular({
    caminho: "/api/corporativo/colaboradores",
    usuario: null
  });

  assert.equal(resultado.resposta.status, 401);
  assert.equal(resultado.atualizacoes.length, 1);

  assert.equal(
    resultado.resposta.cookies.get(NOME)?.value,
    ""
  );
  assert.equal(
    resultado.resposta.cookies.get(NOME)?.options.maxAge,
    0
  );
});

test("portal publico nao consulta autenticacao", async () => {
  const resultado = await simular({
    caminho: "/motorista",
    usuario: null
  });

  assert.equal(resultado.resposta.status, 200);
  assert.equal(resultado.atualizacoes.length, 0);
});

test("API proibida retorna 403 com cookie renovado", async () => {
  const resultado = await simular({
    caminho: "/api/ajustes-notas"
  });

  assert.equal(resultado.resposta.status, 403);
  assert.equal(
    resultado.resposta.cookies.get(NOME)?.value,
    "TOKEN_FICTICIO"
  );
});

test("pagina sem sessao redireciona e remove cookie", async () => {
  const resultado = await simular({
    caminho: "/painel",
    usuario: null
  });

  assert.equal(resultado.resposta.status, 307);
  assert.ok(resultado.resposta.destino.endsWith("/login"));
  assert.equal(
    resultado.resposta.cookies.get(NOME)?.options.maxAge,
    0
  );
});
