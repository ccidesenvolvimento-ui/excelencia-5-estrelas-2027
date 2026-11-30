const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

const fonte = fs.readFileSync(
  "src/server/rota-colaboradores-corporativo.ts",
  "utf8"
);

const compilado = ts.transpileModule(fonte, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022
  }
});

function laboratorio({
  guard = true,
  usuario = { id: "usuario-A" },
  contexto = {
    usuarioId: "usuario-A",
    filiais: ["filial-A"],
    permissoes: ["Visão geral:Visualizar"]
  },
  dados = [
    { id: "colaborador-A", filial_id: "filial-A" }
  ],
  erroBanco = null
} = {}) {
  const chamadas = [];
  const modulo = { exports: {} };

  const supabase = {
    from(tabela) {
      chamadas.push(["from", tabela]);

      const consulta = {
        select(campos) {
          chamadas.push(["select", campos]);
          return consulta;
        },
        in(campo, valores) {
          chamadas.push(["in", campo, [...valores]]);
          return consulta;
        },
        order(campo) {
          chamadas.push(["order", campo]);
          return Promise.resolve({
            data: dados,
            error: erroBanco
          });
        }
      };

      return consulta;
    }
  };

  const dependencias = {
    "next/server": {
      NextResponse: {
        json(corpo, opcoes) {
          return {
            status: opcoes.status,
            body: corpo,
            headers: opcoes.headers
          };
        }
      }
    },

    "@/lib/supabase/autorizacao-servidor": {
      async obterContextoCorporativo() {
        chamadas.push(["contexto"]);
        return contexto;
      },
      possuiPermissaoCorporativa(ctx, permissao) {
        chamadas.push(["permissao", permissao]);
        return Boolean(
          ctx &&
          ctx.filiais?.length &&
          ctx.permissoes?.includes(permissao)
        );
      }
    },

    "@/lib/supabase/sessao-servidor": {
      async verificarUsuarioSupabase() {
        chamadas.push(["usuario"]);
        return usuario;
      },
      async criarClienteAutenticadoServidor() {
        chamadas.push(["cliente"]);
        return supabase;
      }
    }
  };

  vm.runInNewContext(compilado.outputText, {
    module: modulo,
    exports: modulo.exports,
    process: {
      env: {
        EXCELENCIA_AUTH_GUARD_ENABLED:
          guard ? "true" : "false"
      }
    },
    require(nome) {
      if (!Object.hasOwn(dependencias, nome)) {
        throw new Error("Dependencia inesperada: " + nome);
      }
      return dependencias[nome];
    }
  });

  return {
    GET: modulo.exports.GET,
    chamadas
  };
}

function consultouBanco(chamadas) {
  return chamadas.some(item => item[0] === "from");
}

test("guard desligado bloqueia a API", async () => {
  const lab = laboratorio({ guard: false });
  const resposta = await lab.GET();

  assert.equal(resposta.status, 403);
  assert.equal(consultouBanco(lab.chamadas), false);
});

test("sem sessao retorna 401 sem consultar banco", async () => {
  const lab = laboratorio({ usuario: null });
  const resposta = await lab.GET();

  assert.equal(resposta.status, 401);
  assert.equal(consultouBanco(lab.chamadas), false);
});

test("sem permissao retorna 403", async () => {
  const lab = laboratorio({
    contexto: {
      usuarioId: "usuario-A",
      filiais: ["filial-A"],
      permissoes: []
    }
  });
  const resposta = await lab.GET();

  assert.equal(resposta.status, 403);
  assert.equal(consultouBanco(lab.chamadas), false);
});

test("identidade diferente do contexto retorna 403", async () => {
  const lab = laboratorio({
    contexto: {
      usuarioId: "outro-usuario",
      filiais: ["filial-A"],
      permissoes: ["Visão geral:Visualizar"]
    }
  });
  const resposta = await lab.GET();

  assert.equal(resposta.status, 403);
  assert.equal(consultouBanco(lab.chamadas), false);
});

test("consulta limita filiais e retorna dados autorizados", async () => {
  const lab = laboratorio();
  const resposta = await lab.GET();

  assert.equal(resposta.status, 200);
  assert.equal(resposta.body.colaboradores.length, 1);
  assert.equal(
    resposta.body.colaboradores[0].filial_id,
    "filial-A"
  );

  const filtro = lab.chamadas.find(item => item[0] === "in");
  assert.equal(filtro[1], "filial_id");
  assert.equal(filtro[2].length, 1);
  assert.equal(filtro[2][0], "filial-A");
});

test("registro de outra filial bloqueia toda a resposta", async () => {
  const lab = laboratorio({
    dados: [
      { id: "colaborador-A", filial_id: "filial-A" },
      { id: "colaborador-B", filial_id: "filial-B" }
    ]
  });

  const resposta = await lab.GET();

  assert.equal(resposta.status, 503);
  assert.equal(
    Object.hasOwn(resposta.body, "colaboradores"),
    false
  );
});

test("filial nula bloqueia toda a resposta", async () => {
  const lab = laboratorio({
    dados: [{ id: "sem-filial", filial_id: null }]
  });

  const resposta = await lab.GET();

  assert.equal(resposta.status, 503);
  assert.equal(
    Object.hasOwn(resposta.body, "colaboradores"),
    false
  );
});

test("erro no banco nao retorna dados parciais", async () => {
  const lab = laboratorio({
    erroBanco: new Error("Falha simulada")
  });
  const resposta = await lab.GET();

  assert.equal(resposta.status, 503);
  assert.equal(
    Object.hasOwn(resposta.body, "colaboradores"),
    false
  );
});

test("respostas possuem Cache-Control no-store", async () => {
  const lab = laboratorio();
  const resposta = await lab.GET();

  assert.equal(
    resposta.headers["Cache-Control"],
    "no-store"
  );
});
