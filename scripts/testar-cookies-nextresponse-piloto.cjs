const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const { NextRequest, NextResponse } = require("next/server");

const codigo = ts.transpileModule(
  fs.readFileSync("src/server/proxy-autorizacao-piloto.ts", "utf8"),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022
    }
  }
).outputText;

const EXPIRADO = new Date("2000-01-01T00:00:00Z");

async function executar(modo, caminho =
  "/api/corporativo/colaboradores") {
  const modulo = { exports: {} };

  const dependencias = {
    "next/server": { NextResponse },
    "@/lib/permissoes-rotas": {
      permissaoParaRota() { return null; }
    },
    "@supabase/ssr": {
      createServerClient(_url, _key, opcoes) {
        return {
          auth: {
            async getUser() {
              const setAll = opcoes.cookies.setAll;

              if (modo === "multiplos") {
                setAll([{
                  name: "sb-lab-0",
                  value: "FICTICIO_A",
                  options: {
                    path: "/", httpOnly: true,
                    secure: true, sameSite: "lax"
                  }
                }]);

                setAll([{
                  name: "sb-lab-1",
                  value: "FICTICIO_B",
                  options: {
                    path: "/", httpOnly: true,
                    secure: true, sameSite: "strict"
                  }
                }]);
              }

              if (modo === "expires") {
                setAll([{
                  name: "sb-lab-0",
                  value: "",
                  options: { path: "/", expires: EXPIRADO }
                }]);
              }

              if (modo === "maxage") {
                setAll([{
                  name: "sb-lab-0",
                  value: "",
                  options: { path: "/", maxAge: 0 }
                }]);
              }

              if (modo === "misturado") {
                setAll([{
                  name: "sb-lab-token",
                  value: "TOKEN_FICTICIO",
                  options: { path: "/", httpOnly: true }
                }]);

                setAll([{
                  name: "sb-lab-remocao",
                  value: "",
                  options: { path: "/", expires: EXPIRADO }
                }]);
              }

              const autorizado =
                modo === "multiplos" || modo === "negado403";

              if (modo === "negado403") {
                setAll([{
                  name: "sb-lab-token",
                  value: "TOKEN_FICTICIO",
                  options: { path: "/", httpOnly: true }
                }]);
              }

              return {
                data: {
                  user: autorizado ? { id: "usuario-ficticio" } : null
                },
                error: null
              };
            }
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
        SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste"
      }
    },
    require(nome) {
      if (!Object.hasOwn(dependencias, nome)) {
        throw new Error("Dependencia inesperada: " + nome);
      }
      return dependencias[nome];
    }
  });

  return modulo.exports.proxy(
    new NextRequest("http://127.0.0.1:3118" + caminho)
  );
}

test("duas chamadas setAll preservam os dois cookies", async () => {
  const r = await executar("multiplos");

  assert.equal(r.status, 200);
  assert.equal(r.cookies.get("sb-lab-0")?.value, "FICTICIO_A");
  assert.equal(r.cookies.get("sb-lab-1")?.value, "FICTICIO_B");
  assert.equal(r.cookies.get("sb-lab-0")?.httpOnly, true);
  assert.equal(r.cookies.get("sb-lab-0")?.secure, true);
  assert.equal(r.cookies.get("sb-lab-0")?.sameSite, "lax");
  assert.equal(r.cookies.get("sb-lab-1")?.sameSite, "strict");
});

test("401 encaminha remocao por Expires", async () => {
  const r = await executar("expires");

  assert.equal(r.status, 401);
  const cookie = r.cookies.get("sb-lab-0");
  assert.equal(cookie?.value, "");
  assert.ok(new Date(cookie.expires).getTime() <= Date.now());
});

test("401 encaminha remocao por Max-Age zero", async () => {
  const r = await executar("maxage");

  assert.equal(r.status, 401);
  assert.equal(r.cookies.get("sb-lab-0")?.maxAge, 0);
  assert.equal(r.cookies.get("sb-lab-0")?.value, "");
});

test("401 nao encaminha token renovado misturado com remocao", async () => {
  const r = await executar("misturado");

  assert.equal(r.status, 401);
  assert.equal(r.cookies.get("sb-lab-token"), undefined);
  assert.equal(r.cookies.get("sb-lab-remocao")?.value, "");
});

test("403 preserva cookie valido quando sessao existe", async () => {
  const r = await executar("negado403", "/api/ajustes-notas");

  assert.equal(r.status, 403);
  assert.equal(
    r.cookies.get("sb-lab-token")?.value,
    "TOKEN_FICTICIO"
  );
});
