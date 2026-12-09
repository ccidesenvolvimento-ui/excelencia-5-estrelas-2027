import "server-only";

import type { NextRequest } from "next/server";

import {
  ambienteAuthPilotoSelecionado,
  COOKIE_AUTH_PILOTO,
  obterContextoAuthPilotoServidor,
} from "@/lib/supabase/contexto-auth-piloto-servidor";

import {
  ambienteHttpAuthPilotoValido,
  origemPilotoValida,
  respostaAuthPiloto,
} from "@/lib/supabase/http-auth-piloto-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Entrada = {
  colaboradorId: string;
  tipo: "automatica" | "manual" | "nao_participa";
  categoriaId: number | null;
  motivo: string;
};

type Colaborador = {
  id: string;
  filial_id: string;
  funcao: string | null;
  categoria_id: number | null;
  categorizacao_status: string;
  participa_programa: boolean;
};

type Consulta<T> = {
  select(campos: string): Consulta<T>;
  eq(campo: string, valor: unknown): Consulta<T>;
  maybeSingle(): Promise<{
    data: T | null;
    error: unknown;
  }>;
};

type ClienteLeitura = {
  from<T>(tabela: string): Consulta<T>;
};

type Proposta = {
  colaboradorId: string;
  categoriaId: number | null;
  participaPrograma: boolean;
  categorizacaoStatus: string;
  competenciaInicio: string;
  motivo: string;
  gravacaoAutorizada: false;
  gravacaoExecutada: false;
};

function ambienteValido(): boolean {
  return (
    ambienteAuthPilotoSelecionado() &&
    ambienteHttpAuthPilotoValido() &&
    process.env.EXCELENCIA_RH0034_HTTP_PILOTO_ENABLED === "true" &&
    process.env.EXCELENCIA_RH0034_CLASSIFICACAO_PREVIA_ENABLED === "true" &&
    process.env.EXCELENCIA_RH0034_CONFIRMACAO_ENABLED === "false"
  );
}

async function receberEntrada(
  request: NextRequest
): Promise<unknown> {

  const tipo = request.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();

  if (tipo !== "application/json") {
    throw new Error("Formato invalido.");
  }

  const limite = 4096;

  const tamanho = request.headers.get("content-length");

  if (
    tamanho !== null &&
    (
      !/^\d+$/.test(tamanho) ||
      Number(tamanho) > limite
    )
  ) {
    throw new Error("Conteudo excedente.");
  }

  const leitor = request.body?.getReader();

  if (!leitor) {
    throw new Error("Conteudo ausente.");
  }

  const partes: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {

      const { done, value } = await leitor.read();

      if (done) break;

      total += value.byteLength;

      if (total > limite) {
        throw new Error("Conteudo excedente.");
      }

      partes.push(value);
    }

    return JSON.parse(
      Buffer.concat(partes, total).toString("utf8")
    );

  } finally {
    await leitor.cancel().catch(() => {});
    leitor.releaseLock();
  }

}

export async function POST(request: NextRequest) {

  if (
    !ambienteValido() ||
    !origemPilotoValida(request)
  ) {
    return respostaAuthPiloto({
      erro: "Classificação indisponível.",
      gravacaoExecutada: false,
    }, 403);
  }

  try {

    const token =
      request.cookies.get(COOKIE_AUTH_PILOTO)?.value;

    const contexto =
      await obterContextoAuthPilotoServidor(token);

    if (!contexto) {
      return respostaAuthPiloto({
        erro: "Autenticação necessária.",
      }, 401);
    }

    if (
      contexto.administrador !== true ||
      !contexto.permissoes.includes("RH0034:Visualizar") ||
      !contexto.permissoes.includes("RH0034:Editar") ||
      contexto.filiais.length === 0
    ) {
      return respostaAuthPiloto({
        erro: "Classificação não autorizada.",
      }, 403);
    }

    const { prepararClassificacao } = require(
      "../../../../../scripts/rh0034/gateway-classificacao-piloto.cjs"
    ) as {
      prepararClassificacao: (
        entrada: unknown
      ) => Entrada;
    };

    let entrada: Entrada;

    try {

      entrada = prepararClassificacao(
        await receberEntrada(request)
      );

    } catch {

      return respostaAuthPiloto({
        erro: "Dados de classificação inválidos.",
        gravacaoExecutada: false,
      }, 422);

    }

    const { executarLeituraPiloto } = require(
      "../../../../../scripts/importacoes/transacao-leitura-piloto.cjs"
    ) as {
      executarLeituraPiloto: (entrada: {
        usuarioId: string;
        executar: (
          cliente: ClienteLeitura
        ) => Promise<{
          data: Colaborador | null;
          error: unknown;
        }>;
      }) => Promise<{
        data: Colaborador | null;
        error: unknown;
      }>;
    };

    const consulta = await executarLeituraPiloto({
      usuarioId: contexto.usuarioId,

      executar: cliente => cliente
        .from<Colaborador>("colaboradores")
        .select(
          "id,filial_id,funcao,categoria_id," +
          "categorizacao_status,participa_programa"
        )
        .eq("id", entrada.colaboradorId)
        .maybeSingle(),
    });

    if (consulta.error) {
      return respostaAuthPiloto({
        erro: "Consulta cadastral indisponível.",
      }, 503);
    }

    const colaborador = consulta.data;

    if (
      !colaborador ||
      colaborador.id !== entrada.colaboradorId ||
      !contexto.filiais.includes(colaborador.filial_id)
    ) {
      return respostaAuthPiloto({
        erro: "Colaborador indisponível para classificação.",
      }, 404);
    }

    if (
      colaborador.categorizacao_status !== "pendente" ||
      colaborador.categoria_id !== null ||
      colaborador.participa_programa !== false
    ) {
      return respostaAuthPiloto({
        erro: "O cadastro não está pendente de classificação inicial.",
      }, 409);
    }

    const { proporClassificacao } = require(
      "../../../../../scripts/rh0034/decisao-classificacao-piloto.cjs"
    ) as {
      proporClassificacao: (entrada: {
        colaborador: Colaborador;
        decisao: {
          tipo: Entrada["tipo"];
          categoriaId: Entrada["categoriaId"];
        };
        competenciaInicio: string;
        motivo: string;
      }) => Proposta;
    };

    let proposta: Proposta;

    try {

      proposta = proporClassificacao({
        colaborador,
        decisao: {
          tipo: entrada.tipo,
          categoriaId: entrada.categoriaId,
        },
        competenciaInicio: "2027-01-01",
        motivo: entrada.motivo,
      });

    } catch {

      return respostaAuthPiloto({
        erro:
          "A decisão proposta não atende às regras de classificação.",
        gravacaoExecutada: false,
      }, 422);

    }

    const atualizado =
      await obterContextoAuthPilotoServidor(token);

    if (
      !atualizado ||
      atualizado.usuarioId !== contexto.usuarioId ||
      atualizado.administrador !== true ||
      !atualizado.permissoes.includes("RH0034:Visualizar") ||
      !atualizado.permissoes.includes("RH0034:Editar") ||
      !atualizado.filiais.includes(colaborador.filial_id)
    ) {
      return respostaAuthPiloto({
        erro: "Autorização alterada. Faça uma nova consulta.",
      }, 403);
    }

    if (
      proposta.gravacaoAutorizada !== false ||
      proposta.gravacaoExecutada !== false
    ) {
      throw new Error("Proposta inconsistente.");
    }

    let vinculo = {};

    if (
      process.env.EXCELENCIA_RH0034_CLASSIFICACAO_VINCULO_LAB
        === "true"
    ) {

      const {
        obterChaveClassificacaoPiloto
      } = require(
        "../../../../../scripts/rh0034/configuracao-classificacao-piloto.cjs"
      );

      const {
        emitirComprovanteClassificacao
      } = require(
        "../../../../../scripts/rh0034/vinculo-classificacao-piloto.cjs"
      );

      const chave =
        obterChaveClassificacaoPiloto(process.env);

      const emitido =
        emitirComprovanteClassificacao({

          chave,

          usuarioId: atualizado.usuarioId,

          filialId: colaborador.filial_id,

          entrada: {
            colaboradorId: entrada.colaboradorId,
            decisao: {
              tipo: entrada.tipo,
              categoriaId: entrada.categoriaId
            },
            motivo: entrada.motivo
          }

        });

      if (
        emitido.colaboradorId !== proposta.colaboradorId ||
        emitido.podeGravar !== false ||
        emitido.gravacaoExecutada !== false
      ) {

        throw new Error("Comprovante inconsistente.");

      }

      vinculo = {

        comprovante: emitido.comprovante,

        operacaoId: emitido.operacaoId,

        expiraEm: emitido.expiraEm

      };

    }

    return respostaAuthPiloto({
      ...vinculo,
      estado: "revisada_sem_persistencia",
      colaboradorId: proposta.colaboradorId,
      categoriaId: proposta.categoriaId,
      participaPrograma: proposta.participaPrograma,
      categorizacaoStatus: proposta.categorizacaoStatus,
      competenciaInicio: proposta.competenciaInicio,
      exigeValidacaoHistorica: true,
      podeConfirmar: false,
      gravacaoExecutada: false,
    });

  } catch {

    return respostaAuthPiloto({
      erro: "Não foi possível revisar a classificação.",
      gravacaoExecutada: false,
    }, 503);

  }

}
