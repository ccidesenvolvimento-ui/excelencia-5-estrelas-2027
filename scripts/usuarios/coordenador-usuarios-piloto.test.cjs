"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  coordenarCadastro
} = require("./coordenador-usuarios-piloto.cjs");

const auth = require(
  "./criar-conta-auth-piloto.cjs"
);

const gateway = require(
  "./gateway-usuarios-piloto.cjs"
);

const ADMIN = {
  usuarioId: "10000000-0000-4000-8000-000000000001",
  administrador: true,
  filiais: [
    "10000000-0000-4000-8000-000000000002"
  ],
  permissoes: [
    "Configurações:Visualizar",
    "Configurações:Editar",
    "Visão geral:Visualizar"
  ]
};

const CADASTRO = {
  nome: "Usuario Ficticio",
  email: "teste@example.invalid",
  senha: "SenhaFicticia!2027",
  filiais: ADMIN.filiais,
  permissoes: [
    "Visão geral:Visualizar"
  ]
};

const ENV = {
  EXCELENCIA_USUARIOS_CRIACAO_ENABLED: "true",
  EXCELENCIA_USUARIOS_AUTH_TOKEN: "token-ficticio"
};

function dependencias() {

  const chamadas = [];

  return {

    chamadas,

    deps: {

      gateway: {

        validarAdministrador:
          gateway.validarAdministrador,

        validarAmbiente() {},

        async reservarCadastro(ctx, entrada) {

          chamadas.push("reservar");

          return entrada.id;

        },

        async registrarResultadoAuth(ctx, entrada) {

          chamadas.push(
            "registrar:" + entrada.estado
          );

          return entrada.estado;

        },

        async concluirCadastro(ctx, entrada) {

          chamadas.push("concluir");

          return entrada.usuarioId;

        }

      },

      auth: {

        validarCadastro: auth.validarCadastro,

        validarAmbiente() {},

        async criarContaAuthPiloto(entrada) {

          chamadas.push("auth");

          return {
            authUsuarioId:
              "10000000-0000-4000-8000-000000000003",
            email: entrada.email
          };

        }

      }

    }

  };

}

test("cadastro autorizado segue a ordem prevista", async () => {

  const { chamadas, deps } = dependencias();

  const resultado = await coordenarCadastro(
    ADMIN,
    CADASTRO,
    async () => ADMIN,
    deps,
    ENV
  );

  assert.ok(resultado.usuarioId);
  assert.ok(resultado.referencia);

  assert.deepEqual(chamadas, [
    "reservar",
    "auth",
    "registrar:auth_criado",
    "concluir"
  ]);

});

test("criacao desabilitada impede operacoes", async () => {

  const { chamadas, deps } = dependencias();

  await assert.rejects(

    coordenarCadastro(
      ADMIN,
      CADASTRO,
      async () => ADMIN,
      deps,
      {
        ...ENV,
        EXCELENCIA_USUARIOS_CRIACAO_ENABLED: "false"
      }
    ),

    { code: "CRIACAO_DESABILITADA" }

  );

  assert.deepEqual(chamadas, []);

});

test("usuario comum nao pode criar contas", async () => {

  const { chamadas, deps } = dependencias();

  await assert.rejects(

    coordenarCadastro(
      { ...ADMIN, administrador: false },
      CADASTRO,
      async () => ADMIN,
      deps,
      ENV
    ),

    { code: "ADMINISTRACAO_NAO_AUTORIZADA" }

  );

  assert.deepEqual(chamadas, []);

});

test("administrador sem permissao de editar e bloqueado", async () => {

  const { chamadas, deps } = dependencias();

  await assert.rejects(

    coordenarCadastro(
      {
        ...ADMIN,
        permissoes: ["Configurações:Visualizar"]
      },
      CADASTRO,
      async () => ADMIN,
      deps,
      ENV
    ),

    { code: "ADMINISTRACAO_NAO_AUTORIZADA" }

  );

  assert.deepEqual(chamadas, []);

});

test("senha fraca e rejeitada antes da reserva", async () => {

  const { chamadas, deps } = dependencias();

  await assert.rejects(

    coordenarCadastro(
      ADMIN,
      { ...CADASTRO, senha: "123" },
      async () => ADMIN,
      deps,
      ENV
    ),

    { code: "CADASTRO_INVALIDO" }

  );

  assert.deepEqual(chamadas, []);

});

test("revalidacao administrativa e obrigatoria", async () => {

  const { chamadas, deps } = dependencias();

  await assert.rejects(

    coordenarCadastro(
      ADMIN,
      CADASTRO,
      null,
      deps,
      ENV
    ),

    { code: "REVALIDACAO_OBRIGATORIA" }

  );

  assert.deepEqual(chamadas, []);

});

test("identidade administrativa alterada impede cadastro", async () => {

  const { chamadas, deps } = dependencias();

  await assert.rejects(

    coordenarCadastro(
      ADMIN,
      CADASTRO,
      async () => ({
        ...ADMIN,
        usuarioId:
          "10000000-0000-4000-8000-000000000004"
      }),
      deps,
      ENV
    ),

    { code: "IDENTIDADE_ADMIN_ALTERADA" }

  );

  assert.deepEqual(chamadas, []);

});

test("reserva duplicada impede nova conta Auth", async () => {

  const { chamadas, deps } = dependencias();

  deps.gateway.reservarCadastro = async () => {

    chamadas.push("reservar");

    throw Object.assign(
      new Error("duplicado"),
      { code: "PG_IDENTIDADE_EXISTENTE" }
    );

  };

  await assert.rejects(

    coordenarCadastro(
      ADMIN,
      CADASTRO,
      async () => ADMIN,
      deps,
      ENV
    ),

    { code: "CADASTRO_JA_REGISTRADO" }

  );

  assert.deepEqual(chamadas, ["reservar"]);

});

test("falha incerta no Auth exige conciliacao", async () => {

  const { chamadas, deps } = dependencias();

  deps.auth.criarContaAuthPiloto = async () => {

    chamadas.push("auth");

    throw Object.assign(
      new Error("resultado incerto"),
      { code: "AUTH_RESULTADO_INCERTO" }
    );

  };

  await assert.rejects(

    coordenarCadastro(
      ADMIN,
      CADASTRO,
      async () => ADMIN,
      deps,
      ENV
    ),

    { code: "CONCILIACAO_NECESSARIA" }

  );

  assert.deepEqual(chamadas, [
    "reservar",
    "auth",
    "registrar:conciliacao_necessaria"
  ]);

});

test("falha na conclusao nao repete criacao Auth", async () => {

  const { chamadas, deps } = dependencias();

  deps.gateway.concluirCadastro = async () => {

    chamadas.push("concluir");

    throw new Error("falha simulada");

  };

  await assert.rejects(

    coordenarCadastro(
      ADMIN,
      CADASTRO,
      async () => ADMIN,
      deps,
      ENV
    ),

    { code: "CONCILIACAO_NECESSARIA" }

  );

  assert.deepEqual(chamadas, [
    "reservar",
    "auth",
    "registrar:auth_criado",
    "concluir"
  ]);

});

test("ambiente Auth incompleto e rejeitado", () => {

  assert.throws(

    () => auth.validarAmbiente({}),

    { code: "AMBIENTE_NAO_AUTORIZADO" }

  );

});

test("ambiente PostgreSQL incompleto e rejeitado", () => {

  assert.throws(

    () => gateway.validarAmbiente({}),

    { code: "AMBIENTE_NAO_AUTORIZADO" }

  );

});

test("resposta Auth com papel privilegiado e rejeitada", () => {

  assert.throws(

    () => auth.interpretarResposta(
      201,
      {
        id: "10000000-0000-4000-8000-000000000003",
        email: CADASTRO.email,
        role: "service_role"
      },
      CADASTRO.email
    ),

    { code: "AUTH_RESULTADO_INCERTO" }

  );

});
