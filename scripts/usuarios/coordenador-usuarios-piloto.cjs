"use strict";

const { randomUUID } = require("node:crypto");

const gateway = require(
  "./gateway-usuarios-piloto.cjs"
);

const auth = require(
  "./criar-conta-auth-piloto.cjs"
);

let ocupado = false;

function falha(code, referencia) {
  return Object.assign(
    new Error(code),
    { code, referencia }
  );
}

async function coordenarCadastro(
  contexto,
  cadastro,
  revalidar,
  deps = { gateway, auth },
  env = process.env
) {

  if (
    env.EXCELENCIA_USUARIOS_CRIACAO_ENABLED !== "true"
  ) {
    throw falha("CRIACAO_DESABILITADA");
  }

  deps.gateway.validarAdministrador(
    contexto, true
  );

  deps.gateway.validarAmbiente(env);
  deps.auth.validarAmbiente(env);

  if (!env.EXCELENCIA_USUARIOS_AUTH_TOKEN) {
    throw falha("AUTH_CREDENCIAL_INDISPONIVEL");
  }

  const identidade =
    deps.auth.validarCadastro(cadastro);

  if (typeof revalidar !== "function") {
    throw falha("REVALIDACAO_OBRIGATORIA");
  }

  if (ocupado) {
    throw falha("CADASTRO_EM_ANDAMENTO");
  }

  ocupado = true;

  const id = randomUUID();
  const usuarioId = randomUUID();

  async function contextoAtual() {

    const atual = await revalidar();

    deps.gateway.validarAdministrador(
      atual, true
    );

    if (
      atual.usuarioId !== contexto.usuarioId
    ) {
      throw falha("IDENTIDADE_ADMIN_ALTERADA");
    }

    return atual;

  }

  try {

    const inicial = await contextoAtual();

    try {

      await deps.gateway.reservarCadastro(
        inicial,
        {
          id,
          usuarioId,
          nome: identidade.nome,
          email: identidade.email,
          filiais: cadastro.filiais,
          permissoes: cadastro.permissoes
        },
        env
      );

    } catch (e) {

      throw falha(
        e.code === "PG_IDENTIDADE_EXISTENTE"
          ? "CADASTRO_JA_REGISTRADO"
          : "RESERVA_NAO_CONFIRMADA",
        id
      );

    }

    let conta;

    try {

      await contextoAtual();

      conta = await deps.auth.criarContaAuthPiloto(
        identidade, env
      );

    } catch (e) {

      const recusado = [
        "AUTH_EMAIL_EXISTENTE",
        "AUTH_CADASTRO_RECUSADO",
        "AUTH_NAO_AUTORIZADO"
      ].includes(e.code);

      try {

        const atual = await contextoAtual();

        await deps.gateway.registrarResultadoAuth(
          atual,
          {
            id,
            authUsuarioId: null,
            estado: recusado
              ? "recusado"
              : "conciliacao_necessaria"
          },
          env
        );

      } catch {

        throw falha(
          "CONCILIACAO_NECESSARIA", id
        );

      }

      throw falha(
        recusado
          ? "AUTH_CADASTRO_RECUSADO"
          : "CONCILIACAO_NECESSARIA",
        id
      );

    }

    try {

      const atual = await contextoAtual();

      await deps.gateway.registrarResultadoAuth(
        atual,
        {
          id,
          authUsuarioId: conta.authUsuarioId,
          estado: "auth_criado"
        },
        env
      );

      const final = await contextoAtual();

      await deps.gateway.concluirCadastro(
        final,
        { id, usuarioId },
        env
      );

      return {
        referencia: id,
        usuarioId
      };

    } catch {

      // Nao repetir o Auth nem excluir a identidade.
      // A operacao permanece disponivel para conciliacao.

      throw falha(
        "CONCILIACAO_NECESSARIA", id
      );

    }

  } finally {

    ocupado = false;

  }

}

module.exports = { coordenarCadastro };
