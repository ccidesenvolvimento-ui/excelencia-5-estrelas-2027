"use strict";

const {
  planejarHistoricoClassificacao
} = require("./planejar-historico-classificacao.cjs");

/*
 * Candidato experimental para ambiente piloto.
 *
 * Recebe uma conexao PostgreSQL dedicada,
 * vinculada a uma sessao validada pelo servidor.
 *
 * Nao configura identidade.
 * Nao concede permissoes.
 * Nao deve ser exposto diretamente via HTTP.
 */

async function persistirClassificacaoInicial(
  cliente,
  {
    colaboradorId,
    decisao,
    motivo
  }
) {

  if (!cliente || typeof cliente.query !== "function") {
    throw new Error("Conexao dedicada obrigatoria.");
  }

  if (
    typeof colaboradorId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      .test(colaboradorId)
  ) {
    throw new Error("Identificador de colaborador invalido.");
  }

  let transacao = false;

  try {

    await cliente.query("BEGIN");
    transacao = true;

    await cliente.query(
      "SET LOCAL statement_timeout = '15s'"
    );

    await cliente.query(
      "SET LOCAL lock_timeout = '3s'"
    );

    const identidade = await cliente.query(`
      SELECT
        auth.uid() AS usuario_id,
        public.eh_administrador_ativo() AS administrador
    `);

    const sessao = identidade.rows[0];

    if (
      !sessao?.usuario_id ||
      sessao.administrador !== true
    ) {
      throw new Error("Administrador ativo obrigatorio.");
    }

    /*
     * Ordem baseada no bloqueio cadastral RH0034.
     * Compatibilidade integral com os demais
     * escritores ainda exige teste de concorrencia.
     */

    await cliente.query(`
      LOCK TABLE
        public.perfis,
        public.permissoes_usuario,
        public.filiais_usuario,
        public.empresas,
        public.filiais,
        public.categorias,
        public.colaboradores,
        public.historico_categorias,
        public.importacoes,
        public.notas_mensais,
        public.regras_classificacao
      IN SHARE ROW EXCLUSIVE MODE
    `);

    const consulta = await cliente.query(`
      SELECT
        c.id,
        c.empresa_id,
        c.filial_id,
        c.funcao,
        c.secao,
        c.categoria_id,
        c.participa_programa,
        c.categorizacao_status,
        c.desligado_manual,
        c.desligado_em,
        auth.uid() AS usuario_id,
        public.eh_administrador_ativo()
          AS administrador,
        public.pode_ler_filial(c.filial_id)
          AS filial_autorizada
      FROM public.colaboradores c
      WHERE c.id = $1::uuid
      FOR UPDATE OF c
    `, [colaboradorId]);

    const colaborador = consulta.rows[0];

    if (
      !colaborador ||
      colaborador.administrador !== true ||
      colaborador.filial_autorizada !== true ||
      colaborador.usuario_id !== sessao.usuario_id
    ) {
      throw new Error(
        "Colaborador inexistente ou nao autorizado."
      );
    }

    if (
      colaborador.categorizacao_status !== "pendente" ||
      colaborador.categoria_id !== null ||
      colaborador.participa_programa !== false
    ) {
      throw new Error(
        "Somente primeira classificacao permitida."
      );
    }

    if (
      colaborador.desligado_manual ||
      colaborador.desligado_em !== null
    ) {
      throw new Error(
        "Colaborador desligado nao permitido."
      );
    }

    const historico = await cliente.query(`
      SELECT id
      FROM public.historico_categorias
      WHERE colaborador_id = $1::uuid
    `, [colaboradorId]);

    const notas = await cliente.query(`
      SELECT id
      FROM public.notas_mensais
      WHERE colaborador_id = $1::uuid
    `, [colaboradorId]);

    if (
      historico.rows.length !== 0 ||
      notas.rows.length !== 0
    ) {
      throw new Error(
        "Historico ou notas existentes."
      );
    }

    /*
     * Recalcula a proposta com os dados
     * recuperados dentro da transacao.
     */

    const plano = planejarHistoricoClassificacao({
      colaborador,
      decisao,
      motivo,
      competenciaInicio: "2027-01-01",
      historico: [],
      notas: [],
      historicoCompleto: true,
      notasCompletas: true
    });

    if (
      plano.estado !== "planejada" ||
      plano.encerrar !== null ||
      !plano.inserir ||
      !plano.atualizarCadastro
    ) {
      throw new Error(
        "Plano inicial inconsistente."
      );
    }

    /*
     * Bloqueio deliberado.
     *
     * Ainda nao executa UPDATE, INSERT ou COMMIT.
     * A autorizacao operacional depende da
     * validacao do contrato de regras e da sessao.
     */

    await cliente.query("ROLLBACK");
    transacao = false;

    return Object.freeze({
      estado: "validado_sem_persistencia",
      colaboradorId,
      plano,
      gravacaoAutorizada: false,
      gravacaoExecutada: false
    });

  } catch (erro) {

    if (transacao) {

      try {
        await cliente.query("ROLLBACK");
      } catch (falhaRollback) {

        throw new AggregateError(
          [erro, falhaRollback],
          "Falha transacional; descartar conexao."
        );

      }

    }

    throw erro;

  }

}

module.exports = {
  persistirClassificacaoInicial
};
