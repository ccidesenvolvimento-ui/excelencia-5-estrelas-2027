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
    permissoes: ["RH0034:Visualizar"]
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
          return consulta;
        },
        range(inicio, fim) {
          chamadas.push(["range", inicio, fim]);
          return Promise.resolve({
            data: dados,
            error: erroBanco,
            count: dados.length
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

    "@/lib/supabase/contexto-auth-piloto-servidor": {
      ambienteAuthPilotoSelecionado() {
        return false;
      },
      COOKIE_AUTH_PILOTO: "__Host-excelencia-piloto-access",
      async obterContextoAuthPilotoServidor() {
        throw new Error("Piloto inesperado.");
      }
    },

    "@/lib/supabase/http-auth-piloto-servidor": {
      ambienteHttpAuthPilotoValido() {
        return false;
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
    GET: () => modulo.exports.GET({
      nextUrl: new URL("https://excelencia.example.invalid/api/corporativo/colaboradores")
    }),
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
      permissoes: ["RH0034:Visualizar"]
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
    "private, no-store"
  );
});

function laboratorioPiloto({
  guard = true,
  habilitado = true,
  ambienteValido = true,
  pagina = "1",
  origem = null,
  site = null,
  cookie = "token-ficticio",
  contexto = {
    usuarioId: "usuario-piloto",
    administrador: true,
    filiais: ["filial-A"],
    permissoes: ["RH0034:Visualizar"]
  },
  dados = [{
    id: "colaborador-A",
    nome: "Colaborador ficticio",
    matricula: "MAT-001",
    filial_id: "filial-A",
    funcao: null,
    situacao_rh: null,
    categoria_id: null,
    categorizacao_status: "pendente",
    participa_programa: false
  }],
  total = dados.length,
  erroBanco = null,
  excecao = false,
  catalogoFiliais = [{
    id: "filial-A",
    nome: "Filial ficticia A",
    ativa: true
  }],
  erroCatalogo = null,
  excecaoCatalogo = false,
} = {}) {

  const chamadas = [];
  const modulo = { exports: {} };

  const consulta = {
    select(campos, opcoes) {
      chamadas.push(["select", campos, opcoes.count]);
      return consulta;
    },
    in(campo, valores) {
      chamadas.push(["in", campo, [...valores]]);
      return consulta;
    },
    order(campo) {
      chamadas.push(["order", campo]);
      return consulta;
    },
    async range(inicio, fim) {
      chamadas.push(["range", inicio, fim]);

      if (excecao) {
        throw new Error("Falha ficticia.");
      }

      return {
        data: dados,
        count: total,
        error: erroBanco
      };
    }
  };

  const dependencias = {
    "next/server": {
      NextResponse: {
        json(body, opcoes) {
          return {
            status: opcoes.status,
            body,
            headers: opcoes.headers
          };
        }
      }
    },

    "@/lib/supabase/contexto-auth-piloto-servidor": {
      ambienteAuthPilotoSelecionado: () => true,
      COOKIE_AUTH_PILOTO: "__Host-excelencia-piloto-access",
      async obterContextoAuthPilotoServidor(token) {
        chamadas.push(["contexto", token]);

        return token === "token-ficticio"
          ? contexto
          : null;
      }
    },

    "@/lib/supabase/http-auth-piloto-servidor": {
      ambienteHttpAuthPilotoValido: () => ambienteValido
    },

    "@/lib/supabase/autorizacao-servidor": {
      obterContextoCorporativo() {
        throw new Error("Fallback corporativo proibido.");
      },
      possuiPermissaoCorporativa() {
        throw new Error("Fallback corporativo proibido.");
      }
    },

    "@/lib/supabase/sessao-servidor": {
      verificarUsuarioSupabase() {
        throw new Error("Fallback de sessao proibido.");
      },
      criarClienteAutenticadoServidor() {
        throw new Error("Fallback de cliente proibido.");
      }
    },

    "../../scripts/importacoes/transacao-leitura-piloto.cjs": {
      async executarLeituraPiloto({ usuarioId, executar }) {
        chamadas.push(["transacao", usuarioId]);

        return executar({
          from(tabela) {
            chamadas.push(["from", tabela]);

            if (tabela === "colaboradores") {
              return consulta;
            }

            if (tabela === "filiais") {
              return {
                select(campos) {
                  chamadas.push([
                    "select-filiais", campos
                  ]);

                  assert.equal(
                    campos,
                    "id,nome,ativa"
                  );

                  return {
                    async in(campo, valores) {

                      chamadas.push([
                        "in-filiais",
                        campo,
                        [...valores]
                      ]);

                      assert.equal(campo, "id");

                      assert.ok(
                        valores.every(
                          id => contexto.filiais.includes(id)
                        )
                      );

                      if (excecaoCatalogo) {
                        throw new Error(
                          "Falha ficticia no catalogo."
                        );
                      }

                      return {
                        data: catalogoFiliais,
                        error: erroCatalogo
                      };
                    }
                  };
                }
              };
            }

            throw new Error(
              "Tabela inesperada: " + tabela
            );
          }
        });
      }
    }
  };

  vm.runInNewContext(compilado.outputText, {
    module: modulo,
    exports: modulo.exports,
    process: {
      env: {
        EXCELENCIA_AUTH_GUARD_ENABLED:
          guard ? "true" : "false",
        EXCELENCIA_RH0034_HTTP_PILOTO_ENABLED:
          habilitado ? "true" : "false",
        EXCELENCIA_PILOTO_APP_ORIGIN:
          "https://excelencia.example.invalid"
      }
    },
    require(nome) {
      if (!Object.hasOwn(dependencias, nome)) {
        throw new Error("Dependencia inesperada: " + nome);
      }
      return dependencias[nome];
    }
  });

  const url = new URL(
    "https://excelencia.example.invalid/api/corporativo/colaboradores"
  );

  url.searchParams.set("pagina", pagina);

  return {
    chamadas,
    GET: () => modulo.exports.GET({
      nextUrl: url,
      headers: {
        get(nome) {
          if (nome === "origin") return origem;
          if (nome === "sec-fetch-site") return site;
          return null;
        }
      },
      cookies: {
        get(nome) {
          if (
            nome === "__Host-excelencia-piloto-access" &&
            cookie !== null
          ) {
            return { value: cookie };
          }
          return undefined;
        }
      }
    })
  };
}

const contextoPiloto = {
  usuarioId: "usuario-piloto",
  administrador: true,
  filiais: ["filial-A"],
  permissoes: ["RH0034:Visualizar"]
};

for (const [nome, opcoes, esperado] of [
  ["guard desligado", { guard: false }, 403],
  ["ambiente invalido", { ambienteValido: false }, 403],
  ["RH0034 desabilitado", { habilitado: false }, 403],
  ["origem externa", {
    origem: "https://externo.invalid"
  }, 403],
  ["site externo", { site: "cross-site" }, 403],
  ["cookie ausente", { cookie: null }, 401],
  ["cookie invalido", { cookie: "invalido" }, 401],
  ["contexto ausente", { contexto: null }, 401],
  ["sem administrador", {
    contexto: { ...contextoPiloto, administrador: false }
  }, 403],
  ["sem permissao", {
    contexto: { ...contextoPiloto, permissoes: [] }
  }, 403],
  ["sem filial", {
    contexto: { ...contextoPiloto, filiais: [] }
  }, 403],
  ["pagina zero", { pagina: "0" }, 422],
  ["pagina invalida", { pagina: "abc" }, 422],
  ["pagina acima do limite", { pagina: "201" }, 422],
]) {

  test("piloto: " + nome, async () => {
    const lab = laboratorioPiloto(opcoes);
    const r = await lab.GET();

    assert.equal(r.status, esperado);

    assert.equal(
      lab.chamadas.some(x => x[0] === "transacao"),
      false
    );

    assert.equal(
      Object.hasOwn(r.body, "colaboradores"),
      false
    );
  });
}

test("piloto: consulta autorizada e escopo restrito", async () => {
  const lab = laboratorioPiloto();
  const r = await lab.GET();

  assert.equal(r.status, 200);
  assert.equal(r.body.total, 1);
  assert.equal(r.body.pagina, 1);
  assert.equal(r.body.tamanho, 100);
  assert.equal(r.body.totalPaginas, 1);
  assert.equal(r.body.colaboradores.length, 1);

  assert.equal(
    r.body.colaboradores[0].filial_id,
    "filial-A"
  );

  assert.equal(
    r.body.colaboradores[0].filial_nome,
    "Filial ficticia A"
  );

  const filtroCatalogo =
    lab.chamadas.find(x => x[0] === "in-filiais");

  assert.equal(filtroCatalogo[1], "id");
  assert.equal(filtroCatalogo[2].length, 1);
  assert.equal(filtroCatalogo[2][0], "filial-A");

  assert.equal(
    lab.chamadas.filter(
      x => x[0] === "transacao"
    ).length,
    1
  );

  assert.equal(
    lab.chamadas.find(x => x[0] === "transacao")[1],
    "usuario-piloto"
  );

  const filtro = lab.chamadas.find(x => x[0] === "in");

  assert.equal(filtro[1], "filial_id");
  assert.equal(filtro[2].length, 1);
  assert.equal(filtro[2][0], "filial-A");

  assert.deepEqual(
    lab.chamadas.find(x => x[0] === "range"),
    ["range", 0, 99]
  );
});

test("piloto: pagina seguinte vazia e consistente", async () => {
  const lab = laboratorioPiloto({
    pagina: "2",
    dados: [],
    total: 1
  });

  const r = await lab.GET();

  assert.equal(r.status, 200);
  assert.equal(r.body.pagina, 2);
  assert.equal(r.body.colaboradores.length, 0);
  assert.equal(r.body.total, 1);

  assert.equal(
    lab.chamadas.some(
      x => x[0] === "from" && x[1] === "filiais"
    ),
    false
  );

  assert.deepEqual(
    lab.chamadas.find(x => x[0] === "range"),
    ["range", 100, 199]
  );
});

for (const [nome, opcoes] of [
  ["filial externa", {
    dados: [{
      id: "A",
      nome: "Teste",
      matricula: "1",
      filial_id: "filial-B"
    }]
  }],
  ["filial nula", {
    dados: [{
      id: "A",
      nome: "Teste",
      matricula: "1",
      filial_id: null
    }]
  }],
  ["registro incompleto", {
    dados: [{ id: "A", filial_id: "filial-A" }]
  }],
  ["total inconsistente", { total: 50 }],
  ["total negativo", { total: -1 }],
  ["total excessivo", { total: 20001 }],
  ["falha no banco", { erroBanco: new Error("Teste") }],
  ["excecao na consulta", { excecao: true }],
]) {

  test("piloto: bloqueia " + nome, async () => {
    const lab = laboratorioPiloto(opcoes);
    const r = await lab.GET();

    assert.equal(r.status, 503);
    assert.equal(
      Object.hasOwn(r.body, "colaboradores"),
      false
    );
  });
}

test("piloto: cache privado e no-store", async () => {
  const r = await laboratorioPiloto().GET();

  assert.equal(r.status, 200);
  assert.equal(
    r.headers["Cache-Control"],
    "private, no-store"
  );
  assert.equal(
    r.headers["X-Content-Type-Options"],
    "nosniff"
  );
});


// Contrato de identificacao das filiais no piloto.

for (const [nome, opcoes] of [

  ["catalogo ausente", {
    catalogoFiliais: []
  }],

  ["catalogo invalido", {
    catalogoFiliais: null
  }],

  ["filial externa no catalogo", {
    catalogoFiliais: [{
      id: "filial-B",
      nome: "Filial externa",
      ativa: true
    }]
  }],

  ["filial adicional indevida", {
    catalogoFiliais: [
      {
        id: "filial-A",
        nome: "Filial ficticia A",
        ativa: true
      },
      {
        id: "filial-B",
        nome: "Filial externa",
        ativa: true
      }
    ]
  }],

  ["filial inativa", {
    catalogoFiliais: [{
      id: "filial-A",
      nome: "Filial ficticia A",
      ativa: false
    }]
  }],

  ["nome ausente", {
    catalogoFiliais: [{
      id: "filial-A",
      ativa: true
    }]
  }],

  ["nome vazio", {
    catalogoFiliais: [{
      id: "filial-A",
      nome: "   ",
      ativa: true
    }]
  }],

  ["erro no catalogo", {
    erroCatalogo: new Error("Falha ficticia")
  }],

  ["excecao no catalogo", {
    excecaoCatalogo: true
  }],

]) {

  test("filiais: bloqueia " + nome, async () => {

    const lab = laboratorioPiloto(opcoes);
    const r = await lab.GET();

    assert.equal(r.status, 503);

    assert.equal(
      Object.hasOwn(r.body, "colaboradores"),
      false
    );

    assert.equal(
      Object.hasOwn(r.body, "filiais"),
      false
    );

    assert.equal(
      r.headers["Cache-Control"],
      "private, no-store"
    );

  });

}

function colaboradorCatalogo(id, filial) {

  return {
    id,
    nome: "Colaborador ficticio " + id,
    matricula: "MAT-" + id,
    filial_id: filial,
    funcao: null,
    situacao_rh: null,
    categoria_id: null,
    categorizacao_status: "pendente",
    participa_programa: false
  };

}

test("filiais: consulta duas filiais autorizadas", async () => {

  const lab = laboratorioPiloto({

    contexto: {
      ...contextoPiloto,
      filiais: ["filial-A", "filial-B", "filial-C"]
    },

    dados: [
      colaboradorCatalogo("A", "filial-A"),
      colaboradorCatalogo("B", "filial-B"),
      colaboradorCatalogo("C", "filial-A")
    ],

    catalogoFiliais: [
      {
        id: "filial-B",
        nome: "Filial ficticia B",
        ativa: true
      },
      {
        id: "filial-A",
        nome: "Filial ficticia A",
        ativa: true
      }
    ]

  });

  const r = await lab.GET();

  assert.equal(r.status, 200);
  assert.equal(r.body.total, 3);

  assert.equal(
    r.body.colaboradores[0].filial_nome,
    "Filial ficticia A"
  );

  assert.equal(
    r.body.colaboradores[1].filial_nome,
    "Filial ficticia B"
  );

  assert.equal(
    r.body.colaboradores[2].filial_nome,
    "Filial ficticia A"
  );

  const filtro = lab.chamadas.find(
    x => x[0] === "in-filiais"
  );

  assert.equal(filtro[2].length, 2);

  assert.equal(
    filtro[2].includes("filial-C"),
    false
  );

});

test("filiais: bloqueia identificadores duplicados", async () => {

  const lab = laboratorioPiloto({

    contexto: {
      ...contextoPiloto,
      filiais: ["filial-A", "filial-B"]
    },

    dados: [
      colaboradorCatalogo("A", "filial-A"),
      colaboradorCatalogo("B", "filial-B")
    ],

    catalogoFiliais: [
      {
        id: "filial-A",
        nome: "Filial ficticia A",
        ativa: true
      },
      {
        id: "filial-A",
        nome: "Filial duplicada",
        ativa: true
      }
    ]

  });

  const r = await lab.GET();

  assert.equal(r.status, 503);

  assert.equal(
    Object.hasOwn(r.body, "colaboradores"),
    false
  );

});

test("filiais: bloqueia catalogo de outra pagina", async () => {

  const lab = laboratorioPiloto({

    contexto: {
      ...contextoPiloto,
      filiais: ["filial-A", "filial-B"]
    },

    catalogoFiliais: [{
      id: "filial-B",
      nome: "Filial de outra pagina",
      ativa: true
    }]

  });

  const r = await lab.GET();

  assert.equal(r.status, 503);

  assert.equal(
    Object.hasOwn(r.body, "colaboradores"),
    false
  );

});

test("filiais: normaliza espacos no nome", async () => {

  const lab = laboratorioPiloto({

    catalogoFiliais: [{
      id: "filial-A",
      nome: "  Filial ficticia A  ",
      ativa: true
    }]

  });

  const r = await lab.GET();

  assert.equal(r.status, 200);

  assert.equal(
    r.body.colaboradores[0].filial_nome,
    "Filial ficticia A"
  );

});
