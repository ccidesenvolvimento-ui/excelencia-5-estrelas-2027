import { NextResponse, type NextRequest } from "next/server";

import {
  obterContextoCorporativo,
} from "@/lib/supabase/autorizacao-servidor";

import {
  criarClienteAutenticadoServidor,
  verificarUsuarioSupabase,
} from "@/lib/supabase/sessao-servidor";

import {
  ambienteAuthPilotoSelecionado,
  COOKIE_AUTH_PILOTO,
  obterContextoAuthPilotoServidor,
} from "@/lib/supabase/contexto-auth-piloto-servidor";

import {
  ambienteHttpAuthPilotoValido,
  origemPilotoValida,
} from "@/lib/supabase/http-auth-piloto-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LIMITE_BYTES = 15 * 1024 * 1024;

type ResultadoPrevia = {
  aba: string;
  linhaCabecalho: number;
  totalAnalisado: number;
  linhasValidas: number;
  linhasComErro: number;
  erros: Array<{
    linha: number;
    problemas: string[];
  }>;
  classificacao: {
    analisados: number;
    naoParticipantes: number;
    categoriaTruckToco: number;
    categoriaOperadores: number;
    pendentes: number;
    gravacaoAutorizada: false;
  };
  linhasRepetidasConsolidadas: number;
  colaboradoresComDivergencia: number;
  registros: Array<{
    linha: number;
    coligada: string;
    filial: string;
    chapa: string;
    nome: string;
    funcao: string;
    cargo: string;
    secao: string;
    situacao: string;
  }>;
};

function responder(
  dados: Record<string, unknown>,
  status: number
) {
  return NextResponse.json(dados, {
    status,
    headers: {
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function lerArquivoLimitado(
  request: NextRequest
): Promise<Buffer> {
  if (!request.body) {
    throw new Error("Arquivo ausente.");
  }

  const leitor = request.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await leitor.read();

      if (done) break;

      total += value.byteLength;

      if (total > LIMITE_BYTES) {
        throw new Error("Arquivo acima do limite de 15 MB.");
      }

      partes.push(value);
    }
  } finally {
    await leitor.cancel().catch(() => undefined);
    leitor.releaseLock();
  }

  if (total === 0) {
    throw new Error("Arquivo vazio.");
  }

  return Buffer.concat(partes, total);
}

export async function POST(request: NextRequest) {
  if (process.env.EXCELENCIA_AUTH_GUARD_ENABLED !== "true") {
    return responder({ erro: "Prévia desabilitada." }, 403);
  }

  const piloto = ambienteAuthPilotoSelecionado();

  if (
    piloto &&
    (
      !ambienteHttpAuthPilotoValido() ||
      !origemPilotoValida(request) ||
      process.env.EXCELENCIA_RH0034_HTTP_PILOTO_ENABLED !== "true"
    )
  ) {
    return responder({
      erro: "Prévia RH0034 não autorizada no piloto.",
    }, 403);
  }

  try {
    const contextoPiloto = piloto
      ? await obterContextoAuthPilotoServidor(
          request.cookies.get(COOKIE_AUTH_PILOTO)?.value
        )
      : null;

    const usuario = piloto
      ? contextoPiloto
        ? { id: contextoPiloto.usuarioId }
        : null
      : await verificarUsuarioSupabase();

    if (!usuario) {
      return responder({ erro: "Autenticação necessária." }, 401);
    }

    const contexto = piloto
      ? contextoPiloto
      : await obterContextoCorporativo();

    if (
      !contexto ||
      contexto.usuarioId !== usuario.id ||
      !contexto.administrador ||
      contexto.filiais.length === 0
    ) {
      return responder({ erro: "Acesso não autorizado." }, 403);
    }

    type Cliente = Awaited<
      ReturnType<typeof criarClienteAutenticadoServidor>
    >;

    async function consultar<T>(
      executar: (cliente: Cliente) => Promise<T>
    ): Promise<T> {

      if (!piloto) {
        const cliente =
          await criarClienteAutenticadoServidor();

        return executar(cliente);
      }

      if (
        !contexto ||
        !usuario ||
        contexto.usuarioId !== usuario.id ||
        contexto.administrador !== true ||
        contexto.filiais.length === 0 ||
        !ambienteHttpAuthPilotoValido() ||
        !origemPilotoValida(request) ||
        process.env.EXCELENCIA_RH0034_HTTP_PILOTO_ENABLED !== "true"
      ) {
        throw new Error("Contexto RH0034 inválido.");
      }

      const { executarLeituraPiloto } = require(
        "../../../../../scripts/importacoes/transacao-leitura-piloto.cjs"
      ) as {
        executarLeituraPiloto: (
          entrada: {
            usuarioId: string;
            executar: (cliente: Cliente) => Promise<T>;
          }
        ) => Promise<T>;
      };

      return executarLeituraPiloto({
        usuarioId: usuario.id,
        executar,
      });
    }

    const { data: autorizado, error: erroPermissao } =
      await consultar(async cliente =>
        await cliente.rpc("pode_importar_tipo", {
          p_tipo: "rh0034",
        })
      );

    if (erroPermissao || autorizado !== true) {
      return responder({ erro: "Importação não autorizada." }, 403);
    }

    const tipo = request.headers.get("content-type") ?? "";

    if (
      tipo.split(";")[0].trim().toLowerCase() !==
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    ) {
      return responder({ erro: "Formato não permitido." }, 415);
    }

    const tamanhoInformado = request.headers.get("content-length");

    if (
      tamanhoInformado !== null &&
      (!/^[0-9]+$/.test(tamanhoInformado) ||
        Number(tamanhoInformado) > LIMITE_BYTES)
    ) {
      return responder({ erro: "Tamanho não permitido." }, 413);
    }

    let arquivo: Buffer;

    try {
      arquivo = await lerArquivoLimitado(request);
    } catch {
      return responder({ erro: "Arquivo vazio ou acima do limite." }, 413);
    }

    if (
      arquivo.length < 4 ||
      arquivo.subarray(0, 4).toString("hex") !== "504b0304"
    ) {
      return responder({ erro: "Estrutura XLSX inválida." }, 422);
    }

    // Importador CJS exclusivamente no servidor Node.
    // Sem gravação, sem service_role e sem dados pessoais na resposta.
    const {
      processarXlsxRh0034,
    } = require("../../../../../scripts/rh0034/processar-xlsx.cjs") as {
      processarXlsxRh0034: (
        buffer: Buffer
      ) => Promise<ResultadoPrevia>;
    };

    let resultado: ResultadoPrevia;

    try {
      resultado = await processarXlsxRh0034(arquivo);
    } catch {
      return responder({
        erro: "Não foi possível validar a estrutura da RH0034.",
      }, 422);
    }

    // As consultas usam exclusivamente a sessao autenticada.
    // O RLS continua limitando as filiais visiveis.
    const {
      carregarCatalogosCorporativosRh0034,
    } = require("../../../../../scripts/rh0034/carregar-catalogos-corporativos.cjs") as {
      carregarCatalogosCorporativosRh0034: (
        cliente: unknown,
        filiais: string[]
      ) => Promise<{
        empresas: Array<Record<string, unknown>>;
        filiais: Array<Record<string, unknown>>;
        colaboradores: Array<Record<string, unknown>>;
        filiaisAutorizadas: string[];
        paginasCompletas: boolean;
        coberturaGlobalVerificada: boolean;
        somenteLeitura: boolean;
      }>;
    };

    const {
      compararCadastroRh0034,
    } = require("../../../../../scripts/rh0034/comparar-cadastro.cjs") as {
      compararCadastroRh0034: (
        registros: ResultadoPrevia["registros"],
        empresas: Array<Record<string, unknown>>,
        filiais: Array<Record<string, unknown>>,
        colaboradores: Array<Record<string, unknown>>,
        autorizadas: string[]
      ) => {
        totalAnalisado: number;
        inclusoesConfirmadas: number;
        inclusoesPotenciais: number;
        atualizacoes: number;
        semAlteracoes: number;
        bloqueados: number;
        conflitosManuais: number;
        classificacoesManuaisCompativeis: number;
        coberturaGlobalVerificada: boolean;
        comparacaoConclusiva: boolean;
        erros: Array<{
          linha: number;
          problemas: string[];
        }>;
        podeConfirmar: false;
        gravacaoExecutada: false;
      };
    };

    let comparacao;

    try {
      let filiaisAutorizadas = contexto.filiais;

      if (piloto) {
        const atual = await obterContextoAuthPilotoServidor(
          request.cookies.get(COOKIE_AUTH_PILOTO)?.value
        );

        if (
          !atual ||
          atual.usuarioId !== usuario.id ||
          atual.administrador !== true ||
          atual.filiais.length === 0
        ) {
          return responder({
            erro: "Autorização RH0034 não está mais disponível.",
          }, 403);
        }

        const antes = [...contexto.filiais].sort();
        const depois = [...atual.filiais].sort();

        if (JSON.stringify(antes) !== JSON.stringify(depois)) {
          return responder({
            erro: "Escopo alterado. Refaça a prévia.",
          }, 403);
        }

        filiaisAutorizadas = atual.filiais;
      }

      const catalogos = await consultar(async cliente => {

        if (piloto) {
          const permissao = await cliente.rpc(
            "pode_importar_tipo",
            { p_tipo: "rh0034" }
          );

          if (
            permissao.error ||
            permissao.data !== true
          ) {
            throw new Error("Autorização RH0034 recusada.");
          }
        }

        return carregarCatalogosCorporativosRh0034(
          cliente,
          filiaisAutorizadas
        );
      });

      if (
        catalogos.paginasCompletas !== true ||
        catalogos.somenteLeitura !== true ||
        catalogos.coberturaGlobalVerificada !== false
      ) {
        throw new Error("Cobertura de catalogo invalida.");
      }

      comparacao = compararCadastroRh0034(
        resultado.registros,
        catalogos.empresas,
        catalogos.filiais,
        catalogos.colaboradores,
        catalogos.filiaisAutorizadas
      );

      if (
        comparacao.totalAnalisado !== resultado.linhasValidas ||
        comparacao.podeConfirmar !== false ||
        comparacao.gravacaoExecutada !== false
      ) {
        throw new Error("Comparacao inconsistente.");
      }
    } catch {
      return responder({
        erro: "Não foi possível completar a comparação autorizada.",
      }, 503);
    }

    return responder({
      tipo: "rh0034",
      aba: resultado.aba,
      linhaCabecalho: resultado.linhaCabecalho,
      totalAnalisado: resultado.totalAnalisado,
      linhasValidas: resultado.linhasValidas,
      linhasComErro: resultado.linhasComErro,
      linhasRepetidasConsolidadas:
        resultado.linhasRepetidasConsolidadas,
      colaboradoresComDivergencia:
        resultado.colaboradoresComDivergencia,
      classificacao: resultado.classificacao,
      comparacao: {
        inclusoesConfirmadas: 0,
        inclusoesPotenciais: comparacao.inclusoesPotenciais,
        atualizacoes: comparacao.atualizacoes,
        semAlteracoes: comparacao.semAlteracoes,
        bloqueados: comparacao.bloqueados,
        conflitosManuais: comparacao.conflitosManuais,
        classificacoesManuaisCompativeis:
          comparacao.classificacoesManuaisCompativeis,
        coberturaGlobalVerificada: false,
        comparacaoConclusiva:
          comparacao.comparacaoConclusiva,
        erros: comparacao.erros,
      },
      erros: resultado.erros,
      podeConfirmar: false,
      gravacaoExecutada: false,
      aviso: "Prévia técnica. Nenhum colaborador foi gravado.",
    }, 200);
  } catch {
    return responder({
      erro: "Não foi possível autorizar a prévia.",
    }, 503);
  }
}
