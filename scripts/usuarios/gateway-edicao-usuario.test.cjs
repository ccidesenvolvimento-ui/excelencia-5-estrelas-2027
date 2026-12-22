"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const GESTOR =
  "93000000-0000-4000-8000-000000000001";

const USUARIO =
  "93000000-0000-4000-8000-000000000002";

const FILIAL =
  "92000000-0000-4000-8000-000000000001";

const LOGIN = "excelencia_usuarios_login_piloto";

const PAPEL = "excelencia_usuarios_gateway_piloto";

function contexto() {
  return {
    usuarioId: GESTOR,
    administrador: true,
    filiais: [FILIAL],
    permissoes: [
      "Configurações:Visualizar",
      "Configurações:Editar",
      "Visão geral:Visualizar"
    ]
  };
}

function entrada() {
  return {
    usuarioId: USUARIO,
    nome: "Usuario editado",
    filiais: [FILIAL],
    permissoes: ["Visão geral:Visualizar"],
    estadoEsperado: {
      nome: "Usuario editavel",
      administrador: false,
      ativo: true,
      filiais: [FILIAL],
      permissoes: ["Visão geral:Visualizar"]
    }
  };
}

function ambiente() {
  return {
    EXCELENCIA_NOTAS_AMBIENTE: "piloto",
    EXCELENCIA_NOTAS_PILOTO_ENABLED: "true",
    EXCELENCIA_AUTH_GUARD_ENABLED: "true",
    EXCELENCIA_USUARIOS_PG_ENABLED: "true",
    EXCELENCIA_USUARIOS_EDICAO_ENABLED: "true",
    EXCELENCIA_PILOTO_PG_HOST:
      "postgres.piloto.example",
    EXCELENCIA_PILOTO_PG_DATABASE:
      "excelencia5_piloto",
    EXCELENCIA_PILOTO_PG_PORT: "5432",
    EXCELENCIA_PILOTO_PG_IP: "127.0.0.1",
    EXCELENCIA_PILOTO_PG_CA: "CA-FICTICIA",
    EXCELENCIA_USUARIOS_PG_PASSWORD:
      "CREDENCIAL-FICTICIA"
  };
}

function montar(opcoes = {}) {

  const chamadas = [];
  let configuracao;

  const d = entrada();

  const retorno = {
    usuarioId: USUARIO,
    alterado: true,
    estado: {
      ...d.estadoEsperado,
      nome: d.nome
    }
  };

  class ClienteSimulado {

    constructor(config) {
      configuracao = config;
      chamadas.push({ sql: "CONSTRUCTOR" });
    }

    async connect() {
      chamadas.push({ sql: "CONNECT" });
    }

    async query(sql, parametros) {

      sql = sql.trim();

      chamadas.push({ sql, parametros });

      if (sql.includes("FROM pg_roles")) {

        return {
          rows: [{
            banco: "excelencia5_piloto",
            usuario: LOGIN,
            sessao: LOGIN,
            rolsuper: false,
            rolbypassrls: false,
            rolcreaterole: false,
            rolcreatedb: false,
            rolinherit: false,
            rolreplication: false,
            ...opcoes.papel
          }]
        };

      }

      if (sql.includes(".consultar_usuarios()")) {
        return {rows:[{
          dados:{usuarios:[],filiais:[]},
          edicao_disponivel: opcoes.edicaoDisponivel
        }]};
      }

      if (sql.includes(".editar_usuario(")) {

        if (opcoes.codigo) {
          throw Object.assign(
            new Error("Falha simulada"),
            { code: opcoes.codigo }
          );
        }

        return {
          rows: [{
            resultado:
              opcoes.retorno ?? retorno
          }]
        };

      }

      if (sql === "COMMIT") {

        if (opcoes.falhaCommit) {
          throw new Error("Conexao interrompida");
        }

        return {
          command:
            opcoes.comandoCommit ?? "COMMIT"
        };

      }

      return { rows: [] };

    }

    async end() {
      chamadas.push({ sql: "END" });
    }

  }

  const arquivo = path.join(
    __dirname,
    "gateway-usuarios-piloto.cjs"
  );

  const modulo = { exports: {} };

  vm.runInNewContext(
    fs.readFileSync(arquivo, "utf8"),
    {
      module: modulo,
      exports: modulo.exports,
      process: { env: {} },
      require(nome) {

        if (nome === "pg") {
          return { Client: ClienteSimulado };
        }

        if (
          nome === "node:net" ||
          nome === "./validar-edicao-usuario.cjs"
        ) {
          return require(nome);
        }

        throw new Error(
          "Dependencia inesperada: " + nome
        );

      }
    },
    { filename: arquivo }
  );

  return {
    gateway: modulo.exports,
    chamadas,
    configuracao: () => configuracao
  };

}

async function editar(m, c = contexto(),
  d = entrada(), e = ambiente(), revalidar = async () => true) {

  return m.gateway.editarUsuario(c, d, revalidar, e);

}

function encontrou(m, sql) {
  return m.chamadas.some(
    c => c.sql === sql
  );
}

test("Edicao executa transacao e COMMIT", async () => {

  const m = montar();

  const r = await editar(m);

  assert.equal(r.usuarioId, USUARIO);
  assert.equal(r.alterado, true);
  assert.ok(encontrou(m, "BEGIN"));
  assert.ok(encontrou(m, "COMMIT"));
  assert.ok(encontrou(m, "END"));
  assert.equal(encontrou(m, "ROLLBACK"), false);

});

test("Conexao exige TLS e login restrito", async () => {

  const m = montar();

  await editar(m);

  const c = m.configuracao();

  assert.equal(c.user, LOGIN);
  assert.equal(c.ssl.rejectUnauthorized, true);
  assert.equal(
    c.ssl.servername,
    "postgres.piloto.example"
  );

});

test("Gateway seleciona papel restrito", async () => {

  const m = montar();

  await editar(m);

  assert.ok(
    encontrou(m, "SET LOCAL ROLE " + PAPEL)
  );

});

test("Identidade administrativa parametrizada", async () => {

  const m = montar();

  await editar(m);

  const c = m.chamadas.find(
    x => x.sql.includes("set_config")
  );

  assert.equal(
    JSON.stringify(c.parametros),
    JSON.stringify([
      "request.jwt.claim.sub",
      GESTOR
    ])
  );

});

test("Edicao SQL utiliza cinco parametros", async () => {

  const m = montar();

  const d = entrada();

  await editar(m, contexto(), d);

  const c = m.chamadas.find(
    x => x.sql.includes(".editar_usuario(")
  );

  assert.ok(c.sql.includes("$5::jsonb"));

  assert.equal(
    JSON.stringify(c.parametros),
    JSON.stringify([
      d.usuarioId,
      d.nome,
      d.filiais,
      d.permissoes,
      JSON.stringify(d.estadoEsperado)
    ])
  );

});

for (const [nome, preparar, codigo] of [

  [
    "Flag de edicao desabilitada",
    (c,d,e) => {
      e.EXCELENCIA_USUARIOS_EDICAO_ENABLED = "false";
    },
    "EDICAO_DESABILITADA"
  ],

  [
    "Usuario comum bloqueado",
    c => { c.administrador = false; },
    "ADMINISTRACAO_NAO_AUTORIZADA"
  ],

  [
    "Administrador sem permissao de editar",
    c => {
      c.permissoes = ["Configurações:Visualizar"];
    },
    "ADMINISTRACAO_NAO_AUTORIZADA"
  ],

  [
    "Autoedicao bloqueada",
    (c,d) => { d.usuarioId = GESTOR; },
    "ADMINISTRACAO_NAO_AUTORIZADA"
  ],

  [
    "Entrada invalida bloqueada",
    (c,d) => { d.nome = ""; },
    "PG_CADASTRO_INVALIDO"
  ],

  [
    "TLS inseguro bloqueado",
    (c,d,e) => {
      e.NODE_TLS_REJECT_UNAUTHORIZED = "0";
    },
    "AMBIENTE_NAO_AUTORIZADO"
  ]

]) {

  test(nome, async () => {

    const m = montar();
    const c = contexto();
    const d = entrada();
    const e = ambiente();

    preparar(c,d,e);

    await assert.rejects(
      () => editar(m,c,d,e),
      erro => erro.code === codigo
    );

    assert.equal(m.chamadas.length, 0);

  });

}

for (const [sqlstate, codigo] of [

  ["40001", "PG_EDICAO_CONFLITO"],
  ["42501", "PG_NAO_AUTORIZADO"],
  ["22023", "PG_CADASTRO_INVALIDO"],
  ["08006", "PG_OPERACAO_INDISPONIVEL"]

]) {

  test("Tratamento SQLSTATE " + sqlstate, async () => {

    const m = montar({ codigo: sqlstate });

    await assert.rejects(
      () => editar(m),
      erro => erro.code === codigo
    );

    assert.ok(encontrou(m, "ROLLBACK"));
    assert.ok(encontrou(m, "END"));
    assert.equal(encontrou(m, "COMMIT"), false);

  });

}

test("Resposta divergente impede COMMIT", async () => {

  const m = montar({
    retorno: {
      usuarioId: GESTOR,
      alterado: true
    }
  });

  await assert.rejects(() => editar(m));

  assert.ok(encontrou(m, "ROLLBACK"));
  assert.equal(encontrou(m, "COMMIT"), false);

});

test("Login PostgreSQL privilegiado rejeitado", async () => {

  const m = montar({
    papel: { rolsuper: true }
  });

  await assert.rejects(() => editar(m));

  assert.equal(encontrou(m, "BEGIN"), false);
  assert.equal(encontrou(m, "COMMIT"), false);
  assert.ok(encontrou(m, "END"));

});

test("Falha durante COMMIT exige conciliacao", async () => {

  const m = montar({ falhaCommit: true });

  await assert.rejects(
    () => editar(m),
    erro => erro.code === "PG_RESULTADO_INCERTO"
  );

  assert.ok(encontrou(m, "END"));

});

test("Resposta inesperada do COMMIT exige conciliacao", async () => {

  const m = montar({
    comandoCommit: "ROLLBACK"
  });

  await assert.rejects(
    () => editar(m),
    erro => erro.code === "PG_RESULTADO_INCERTO"
  );

});

for (const [nome, valor, esperado] of [
  ["EXECUTE presente", true, true],
  ["EXECUTE ausente", false, false],
  ["indicador ausente", undefined, false]
]) test("Consulta: " + nome, async () => {
  const m=montar({edicaoDisponivel:valor});
  const r=await m.gateway.consultarUsuarios(contexto(), ambiente());
  assert.equal(r.edicaoDisponivel,esperado);
  const c=m.chamadas.find(x=>x.sql.includes(".consultar_usuarios()"));
  assert.ok(c.sql.includes("has_function_privilege"));
  assert.ok(c.sql.includes("to_regprocedure"));
  assert.ok(encontrou(m,"BEGIN READ ONLY"));
  assert.ok(encontrou(m,"ROLLBACK"));
  assert.equal(encontrou(m,"COMMIT"),false);
});

test("Sessão revogada depois do SQL: rollback sem commit", async () => {
  const m=montar();
  await assert.rejects(()=>editar(m,contexto(),entrada(),ambiente(),async()=>{
    assert.ok(m.chamadas.some(c=>c.sql.includes(".editar_usuario(")));
    assert.equal(encontrou(m,"COMMIT"),false);
    return false;
  }),{code:"PG_NAO_AUTORIZADO"});
  assert.ok(encontrou(m,"ROLLBACK"));
  assert.equal(encontrou(m,"COMMIT"),false);
});
test("Falha Auth antes do commit: rollback", async () => {
  const m=montar();
  await assert.rejects(()=>editar(m,contexto(),entrada(),ambiente(),async()=>{throw Error("Auth indisponível")}),{code:"PG_OPERACAO_INDISPONIVEL"});
  assert.ok(encontrou(m,"ROLLBACK"));
  assert.equal(encontrou(m,"COMMIT"),false);
});
test("Gateway exige callback de verificação de sessão", async () => {
  const m=montar();
  await assert.rejects(async()=>m.gateway.editarUsuario(contexto(),entrada(),null,ambiente()),{code:"ADMINISTRACAO_NAO_AUTORIZADA"});
  assert.equal(m.chamadas.length,0);
});
