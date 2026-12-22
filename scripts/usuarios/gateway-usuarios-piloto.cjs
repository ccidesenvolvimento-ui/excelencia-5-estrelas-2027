"use strict";

const { Client } = require("pg");
const net = require("node:net");

const {
  validarEdicao,
  validarRetornoEdicao
} = require("./validar-edicao-usuario.cjs");

const PAPEL = "excelencia_usuarios_gateway_piloto";
const LOGIN = "excelencia_usuarios_login_piloto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function falha(code) {
  return Object.assign(new Error(code), { code });
}

function validarAmbiente(env) {

  if (
    env.EXCELENCIA_NOTAS_AMBIENTE !== "piloto" ||
    env.EXCELENCIA_NOTAS_PILOTO_ENABLED !== "true" ||
    env.EXCELENCIA_AUTH_GUARD_ENABLED !== "true" ||
    env.EXCELENCIA_USUARIOS_PG_ENABLED !== "true" ||
    env.EXCELENCIA_PILOTO_PG_HOST !==
      "postgres.piloto.example" ||
    env.EXCELENCIA_PILOTO_PG_DATABASE !==
      "excelencia5_piloto" ||
    env.EXCELENCIA_PILOTO_PG_PORT !== "5432" ||
    !net.isIP(env.EXCELENCIA_PILOTO_PG_IP || "") ||
    !env.EXCELENCIA_PILOTO_PG_CA ||
    !env.EXCELENCIA_USUARIOS_PG_PASSWORD ||
    env.SUPABASE_URL ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    env.DATABASE_URL ||
    env.CI ||
    env.GITHUB_ACTIONS ||
    env.NODE_TLS_REJECT_UNAUTHORIZED === "0"
  ) {
    throw falha("AMBIENTE_NAO_AUTORIZADO");
  }

}

function validarAdministrador(contexto, edicao) {

  if (
    !contexto ||
    !UUID.test(contexto.usuarioId || "") ||
    contexto.administrador !== true ||
    !Array.isArray(contexto.filiais) ||
    contexto.filiais.length === 0 ||
    !Array.isArray(contexto.permissoes) ||
    !contexto.permissoes.includes(
      "Configurações:Visualizar"
    ) ||
    (
      edicao &&
      !contexto.permissoes.includes(
        "Configurações:Editar"
      )
    )
  ) {
    throw falha("ADMINISTRACAO_NAO_AUTORIZADA");
  }

}

async function executar(
  contexto,
  operacao,
  entrada,
  env,
  revalidarSessao
) {

  validarAmbiente(env);

  validarAdministrador(
    contexto,
    operacao !== "consultar"
  );

  if (!["consultar", "reservar", "registrar", "concluir", "editar"].includes(operacao)) {
    throw falha("OPERACAO_INVALIDA");
  }

  const client = new Client({
    host: env.EXCELENCIA_PILOTO_PG_IP,
    port: 5432,
    database: "excelencia5_piloto",
    user: LOGIN,
    password: env.EXCELENCIA_USUARIOS_PG_PASSWORD,
    ssl: {
      ca: env.EXCELENCIA_PILOTO_PG_CA,
      servername: "postgres.piloto.example",
      rejectUnauthorized: true
    },
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
    ...(operacao === "editar" ? { idle_in_transaction_session_timeout: 30000 } : {}),
    query_timeout: 12000,
    application_name: "excelencia_usuarios_piloto"
  });

  let transacao = false;
  let confirmando = false;

  try {

    await client.connect();

    const verificacao = await client.query(`
      SELECT
        current_database() AS banco,
        current_user AS usuario,
        session_user AS sessao,
        rolsuper,
        rolbypassrls,
        rolcreaterole,
        rolcreatedb,
        rolinherit,
        rolreplication
      FROM pg_roles
      WHERE rolname = current_user
    `);

    const papel = verificacao.rows[0];

    if (
      !papel ||
      papel.banco !== "excelencia5_piloto" ||
      papel.usuario !== LOGIN ||
      papel.sessao !== LOGIN ||
      papel.rolsuper ||
      papel.rolbypassrls ||
      papel.rolcreaterole ||
      papel.rolcreatedb ||
      papel.rolinherit ||
      papel.rolreplication
    ) {
      throw falha("PAPEL_PG_INVALIDO");
    }

    await client.query(
      operacao === "consultar"
        ? "BEGIN READ ONLY"
        : "BEGIN"
    );

    transacao = true;

    await client.query(
      "SET LOCAL ROLE " + PAPEL
    );

    await client.query(
      "SELECT set_config($1, $2, true)",
      [
        "request.jwt.claim.sub",
        contexto.usuarioId
      ]
    );

    if (operacao === "consultar") {

      const resultado = await client.query(`
        SELECT
          excelencia_usuarios_privado_piloto
            .consultar_usuarios() AS dados,
          COALESCE(pg_catalog.has_function_privilege(
            current_user,
            pg_catalog.to_regprocedure(
              'excelencia_usuarios_privado_piloto.editar_usuario(uuid,text,uuid[],text[],jsonb)'
            ), 'EXECUTE'
          ), false) AS edicao_disponivel
      `);

      const dados = resultado.rows[0]?.dados;

      if (
        !dados ||
        !Array.isArray(dados.usuarios) ||
        !Array.isArray(dados.filiais)
      ) {
        throw falha("CONSULTA_INVALIDA");
      }

      await client.query("ROLLBACK");

      transacao = false;

      return {
        ...dados,
        edicaoDisponivel: resultado.rows[0]?.edicao_disponivel === true
      };

    }


    const consultas = {

      editar: {
        sql: `SELECT excelencia_usuarios_privado_piloto
          .editar_usuario(
            $1::uuid,
            $2::text,
            $3::uuid[],
            $4::text[],
            $5::jsonb
          ) AS resultado`,
        parametros: [
          entrada.usuarioId,
          entrada.nome,
          entrada.filiais,
          entrada.permissoes,
          JSON.stringify(entrada.estadoEsperado)
        ]
      },

      reservar: {
        sql: `SELECT excelencia_usuarios_privado_piloto
          .reservar_cadastro(
            $1::uuid,$2::uuid,$3::text,$4::text,
            $5::uuid[],$6::text[]
          ) AS resultado`,
        parametros: [
          entrada.id, entrada.usuarioId,
          entrada.email, entrada.nome,
          entrada.filiais, entrada.permissoes
        ],
        esperado: entrada.id
      },
      registrar: {
        sql: `SELECT excelencia_usuarios_privado_piloto
          .registrar_resultado_auth(
            $1::uuid,$2::uuid,$3::text
          ) AS resultado`,
        parametros: [
          entrada.id, entrada.authUsuarioId,
          entrada.estado
        ],
        esperado: entrada.estado
      },
      concluir: {
        sql: `SELECT excelencia_usuarios_privado_piloto
          .concluir_cadastro($1::uuid) AS resultado`,
        parametros: [entrada.id],
        esperado: entrada.usuarioId
      }
    };

    const consulta = consultas[operacao];

    const resultado = await client.query(
      consulta.sql, consulta.parametros
    );

    if (
      operacao === "editar"
        ? !validarRetornoEdicao(
            resultado.rows[0]?.resultado,
            entrada
          )
        : resultado.rows[0]?.resultado !==
            consulta.esperado
    ) {
      throw falha("RESULTADO_INCONSISTENTE");
    }

    // A transação ainda não está confirmada. Revalidar a mesma sessão
    // remotamente após a função SQL e antes do COMMIT. Falha implica rollback
    // de dados e auditoria. Não é uma transação distribuída com o Auth.
    if (operacao === "editar" && (await revalidarSessao()) !== true) {
      throw falha("42501");
    }

    confirmando = true;

    const commit = await client.query("COMMIT");

    if (commit.command !== "COMMIT") {
      throw falha("PG_RESULTADO_INCERTO");
    }

    transacao = false;

    return resultado.rows[0].resultado;

  } catch (e) {

    if (transacao) {
      try {
        await client.query("ROLLBACK");
      } catch {}
    }

    if (confirmando) {
      throw falha("PG_RESULTADO_INCERTO");
    }

    if (e.code === "40001") {
      throw falha("PG_EDICAO_CONFLITO");
    }

    if (e.code === "42501") {
      throw falha("PG_NAO_AUTORIZADO");
    }

    if (e.code === "23505") {
      throw falha("PG_IDENTIDADE_EXISTENTE");
    }

    if (e.code === "22023") {
      throw falha("PG_CADASTRO_INVALIDO");
    }

    throw falha("PG_OPERACAO_INDISPONIVEL");

  } finally {

    await client.end().catch(() => {});

  }

}

function consultarUsuarios(
  contexto,
  env = process.env
) {
  return executar(
    contexto,
    "consultar",
    null,
    env
  );
}


function reservarCadastro(
  contexto, entrada, env = process.env
) {
  return executar(
    contexto, "reservar", entrada, env
  );
}

function registrarResultadoAuth(
  contexto, entrada, env = process.env
) {
  return executar(
    contexto, "registrar", entrada, env
  );
}

function concluirCadastro(
  contexto, entrada, env = process.env
) {
  return executar(
    contexto, "concluir", entrada, env
  );
}

function editarUsuario(
  contexto, entrada, revalidarSessao, env = process.env
) {

  validarAmbiente(env);

  validarAdministrador(contexto, true);

  if (env.EXCELENCIA_USUARIOS_EDICAO_ENABLED !== "true") {
    throw falha("EDICAO_DESABILITADA");
  }

  const dados = validarEdicao(entrada);

  if (!dados) {
    throw falha("PG_CADASTRO_INVALIDO");
  }

  if (dados.usuarioId === contexto.usuarioId.toLowerCase()) {
    throw falha("ADMINISTRACAO_NAO_AUTORIZADA");
  }

  if (typeof revalidarSessao !== "function") {
    throw falha("ADMINISTRACAO_NAO_AUTORIZADA");
  }

  return executar(
    contexto, "editar", dados, env, revalidarSessao
  );
}

module.exports = {
  editarUsuario,
  validarAmbiente,
  validarAdministrador,
  consultarUsuarios,
  reservarCadastro,
  registrarResultadoAuth,
  concluirCadastro
};
