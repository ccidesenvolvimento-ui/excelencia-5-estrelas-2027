"use strict";

const IDENTIDADES = Object.freeze({
  preparacao: Object.freeze({
    login: "excelencia_preparador_login_piloto",
    papel: "excelencia_notas_preparador_piloto",
    oposto: "excelencia_notas_confirmador_piloto",
  }),

  confirmacao: Object.freeze({
    login: "excelencia_confirmador_login_piloto",
    papel: "excelencia_notas_confirmador_piloto",
    oposto: "excelencia_notas_preparador_piloto",
  }),
});

const SQL_IDENTIDADE = `
SELECT
  pg_catalog.current_database() AS banco,
  session_user::text AS login,
  current_user::text AS papel_atual,

  r.rolcanlogin AS permite_login,
  r.rolsuper AS superusuario,
  r.rolbypassrls AS ignora_rls,
  r.rolcreaterole AS cria_papeis,
  r.rolcreatedb AS cria_bancos,
  r.rolreplication AS replicacao,
  r.rolinherit AS herda_privilegios,

  COALESCE(
    (
      SELECT s.ssl
      FROM pg_catalog.pg_stat_ssl s
      WHERE s.pid = pg_catalog.pg_backend_pid()
    ),
    false
  ) AS tls,

  pg_catalog.current_setting(
    'row_security'
  ) AS row_security,

  pg_catalog.pg_has_role(
    session_user,
    $1::text,
    'MEMBER'
  ) AS membro_papel_esperado,

  pg_catalog.pg_has_role(
    session_user,
    $2::text,
    'MEMBER'
  ) AS membro_papel_oposto

FROM pg_catalog.pg_roles r
WHERE r.rolname = session_user
`;

function rejeitar() {
  throw new Error(
    "Identidade PostgreSQL piloto nao autorizada."
  );
}

async function verificarConexaoPostgresqlPiloto({
  cliente,
  finalidade,
}) {

  if (
    !cliente ||
    typeof cliente.query !== "function" ||
    !Object.hasOwn(IDENTIDADES, finalidade)
  ) {
    rejeitar();
  }

  const identidade = IDENTIDADES[finalidade];

  let resposta;

  try {
    resposta = await cliente.query(
      SQL_IDENTIDADE,
      [
        identidade.papel,
        identidade.oposto,
      ]
    );
  } catch {
    rejeitar();
  }

  if (
    !Array.isArray(resposta?.rows) ||
    resposta.rows.length !== 1
  ) {
    rejeitar();
  }

  const dados = resposta.rows[0];

  if (
    !dados ||
    dados.banco !== "excelencia5_piloto" ||
    dados.login !== identidade.login ||
    dados.papel_atual !== identidade.login ||
    dados.permite_login !== true ||
    dados.superusuario !== false ||
    dados.ignora_rls !== false ||
    dados.cria_papeis !== false ||
    dados.cria_bancos !== false ||
    dados.replicacao !== false ||
    dados.herda_privilegios !== false ||
    dados.tls !== true ||
    dados.row_security !== "on" ||
    dados.membro_papel_esperado !== true ||
    dados.membro_papel_oposto !== false
  ) {
    rejeitar();
  }

  return Object.freeze({
    identidadeVerificada: true,
    banco: dados.banco,
    login: identidade.login,
    papel: identidade.papel,
    tls: true,
    gravacaoExecutada: false,
  });
}

module.exports = {
  verificarConexaoPostgresqlPiloto,
};
