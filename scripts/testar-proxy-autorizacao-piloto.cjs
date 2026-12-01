const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

const fonte = fs.readFileSync(
  "src/server/proxy-autorizacao-piloto.ts", "utf8"
);

const compilado = ts.transpileModule(fonte, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022
  }
});

function laboratorio({
  caminho = "/painel",
  metodo = "GET",
  guard = true,
  configuracao = true,
  usuario = { id: "usuario-A" },
  perfil = { usuario_id: "usuario-A" },
  filiais = [{ filial_id: "filial-A" }],
  permissoes = [{ permissao: "Visão geral:Visualizar" }]
} = {}) {
  const chamadas = [];
  const modulo = { exports: {} };

  class Resposta {
    constructor(corpo, opcoes = {}) {
      this.status = opcoes.status || 200;
      this.body = corpo;
      this.headers = opcoes.headers || {};
      const cookies = new Map();
      this.cookies = {
        set(nome, valor, opcoes) {
          if (typeof nome === "object" && nome !== null) {
            const { name, value, ...options } = nome;
            cookies.set(name, { value, ...options });
          } else {
            cookies.set(nome, { value: valor, ...opcoes });
          }
        },
        get(nome) {
          return cookies.get(nome);
        },
        getAll() {
          return Array.from(cookies, ([name, cookie]) => ({
            name,
            ...cookie
          }));
        }
      };
    }

    static next() {
      return new Resposta(null, { status: 200 });
    }

    static redirect(url) {
      const resposta = new Resposta(null, { status: 307 });
      resposta.destino = String(url);
      return resposta;
    }

    static json(corpo, opcoes = {}) {
      return new Resposta(corpo, opcoes);
    }
  }

  const supabase = {
    auth: {
      async getUser() {
        chamadas.push("getUser");
        return { data: { user: usuario }, error: null };
      }
    },

    from(tabela) {
      chamadas.push("from:" + tabela);

      const consulta = {
        select() { return consulta; },
        eq() { return consulta; },
        maybeSingle: async () => ({
          data: perfil,
          error: null
        }),
        limit: async () => ({
          data: tabela === "filiais_usuario"
            ? filiais
            : permissoes,
          error: null
        })
      };
      return consulta;
    }
  };

  const dependencias = {
    "@supabase/ssr": {
      createServerClient() {
        chamadas.push("createServerClient");
        return supabase;
      }
    },
    "next/server": {
      NextResponse: Resposta
    },
    "@/lib/permissoes-rotas": {
      permissaoParaRota(rota) {
        if (rota === "/painel") return "Visão geral:Visualizar";
        if (rota === "/configuracoes") return "Configurações:Visualizar";
        return null;
      }
    }
  };

  vm.runInNewContext(compilado.outputText, {
    module: modulo,
    exports: modulo.exports,
    URL,
    process: {
      env: {
        EXCELENCIA_AUTH_GUARD_ENABLED: guard ? "true" : "false",
        SUPABASE_URL: configuracao
          ? "https://lab.example"
          : "",
        SUPABASE_PUBLISHABLE_KEY: configuracao
          ? "sb_publishable_teste_ficticio"
          : ""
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
    method: metodo,
    nextUrl: {
      pathname: caminho,
      clone() {
        return new URL("http://127.0.0.1:3118" + caminho);
      }
    },
    headers: {
      get(nome) {
        if (nome === "accept") return "text/html";
        return null;
      }
    },
    cookies: {
      getAll() { return []; },
      set() {}
    }
  };

  return {
    executar: () => modulo.exports.proxy(request),
    chamadas
  };
}

test("guard desligado nao ativa autenticacao", async () => {
  const lab = laboratorio({ guard: false });
  const resposta = await lab.executar();

  assert.equal(resposta.status, 200);
  assert.equal(lab.chamadas.length, 0);
});

test("login permanece publico", async () => {
  const lab = laboratorio({ caminho: "/login" });
  const resposta = await lab.executar();

  assert.equal(resposta.status, 200);
  assert.equal(lab.chamadas.length, 0);
});

test("configuracao ausente bloqueia pagina", async () => {
  const lab = laboratorio({ configuracao: false });
  const resposta = await lab.executar();

  assert.equal(resposta.status, 307);
  assert.match(resposta.destino, /\/login$/);
});

test("sem sessao redireciona ao login", async () => {
  const lab = laboratorio({ usuario: null });
  const resposta = await lab.executar();

  assert.equal(resposta.status, 307);
  assert.match(resposta.destino, /\/login$/);
});

test("sem perfil ativo recebe 403", async () => {
  const lab = laboratorio({ perfil: null });
  const resposta = await lab.executar();

  assert.equal(resposta.status, 403);
});

test("sem filial vinculada recebe 403", async () => {
  const lab = laboratorio({ filiais: [] });
  const resposta = await lab.executar();

  assert.equal(resposta.status, 403);
});

test("sem permissao recebe 403", async () => {
  const lab = laboratorio({ permissoes: [] });
  const resposta = await lab.executar();

  assert.equal(resposta.status, 403);
});

test("usuario autorizado acessa painel", async () => {
  const lab = laboratorio();
  const resposta = await lab.executar();

  assert.equal(resposta.status, 200);
  assert.ok(lab.chamadas.includes("from:perfis"));
  assert.ok(lab.chamadas.includes("from:filiais_usuario"));
  assert.ok(lab.chamadas.includes("from:permissoes_usuario"));
});

test("rota corporativa desconhecida recebe 403", async () => {
  const lab = laboratorio({ caminho: "/area-desconhecida" });
  const resposta = await lab.executar();

  assert.equal(resposta.status, 403);
});

test("API sem sessao recebe 401", async () => {
  const lab = laboratorio({
    caminho: "/api/admin/usuarios",
    usuario: null
  });

  const resposta = await lab.executar();
  assert.equal(resposta.status, 401);
});

test("API com sessao e sem autorizacao explicita recebe 403", async () => {
  const lab = laboratorio({
    caminho: "/api/admin/usuarios",
    perfil: null,
    filiais: [],
    permissoes: []
  });

  const resposta = await lab.executar();

  assert.equal(resposta.status, 403);
  assert.equal(
    lab.chamadas.some(x => x.startsWith("from:")),
    false
  );
});

test("GET colaboradores chega somente ao handler", async () => {
  const lab = laboratorio({
    caminho: "/api/corporativo/colaboradores"
  });
  const resposta = await lab.executar();

  assert.equal(resposta.status, 200);
  assert.equal(
    lab.chamadas.some(x => x.startsWith("from:")),
    false
  );
});

test("POST colaboradores continua bloqueado", async () => {
  const lab = laboratorio({
    caminho: "/api/corporativo/colaboradores",
    metodo: "POST"
  });
  const resposta = await lab.executar();

  assert.equal(resposta.status, 403);
});

test("ranking e ajustes continuam bloqueados", async () => {
  for (const caminho of [
    "/api/ranking-efetivo",
    "/api/ajustes-notas"
  ]) {
    const lab = laboratorio({ caminho });
    const resposta = await lab.executar();
    assert.equal(resposta.status, 403);
  }
});

test("rota semelhante nao entra na lista permitida", async () => {
  const lab = laboratorio({
    caminho: "/api/corporativo/colaboradores/extra"
  });
  const resposta = await lab.executar();

  assert.equal(resposta.status, 403);
});

test("GET colaboradores sem sessao continua bloqueado", async () => {
  const lab = laboratorio({
    caminho: "/api/corporativo/colaboradores",
    usuario: null
  });
  const resposta = await lab.executar();

  assert.equal(resposta.status, 401);
});

test("portal do motorista permanece publico sem sessao", async () => {
  const lab = laboratorio({
    caminho: "/motorista",
    usuario: null
  });

  const resposta = await lab.executar();
  assert.equal(resposta.status, 200);
  assert.equal(lab.chamadas.length, 0);
});

test("recursos internos do motorista permanecem acessiveis", async () => {
  const lab = laboratorio({
    caminho: "/motorista/sw.js",
    usuario: null
  });

  const resposta = await lab.executar();
  assert.equal(resposta.status, 200);
  assert.equal(lab.chamadas.length, 0);
});

test("rota parecida nao recebe acesso publico", async () => {
  const lab = laboratorio({
    caminho: "/motoristas",
    usuario: null
  });

  const resposta = await lab.executar();
  assert.equal(resposta.status, 307);
  assert.ok(resposta.destino.endsWith("/login"));
});
