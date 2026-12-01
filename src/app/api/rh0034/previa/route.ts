import { NextResponse, type NextRequest } from "next/server";

import {
  obterContextoCorporativo,
} from "@/lib/supabase/autorizacao-servidor";

import {
  criarClienteAutenticadoServidor,
  verificarUsuarioSupabase,
} from "@/lib/supabase/sessao-servidor";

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
};

function responder(
  dados: Record<string, unknown>,
  status: number
) {
  return NextResponse.json(dados, {
    status,
    headers: {
      "Cache-Control": "no-store",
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

  try {
    const usuario = await verificarUsuarioSupabase();

    if (!usuario) {
      return responder({ erro: "Autenticação necessária." }, 401);
    }

    const contexto = await obterContextoCorporativo();

    if (
      !contexto ||
      contexto.usuarioId !== usuario.id ||
      !contexto.administrador ||
      contexto.filiais.length === 0
    ) {
      return responder({ erro: "Acesso não autorizado." }, 403);
    }

    const supabase = await criarClienteAutenticadoServidor();

    const { data: autorizado, error: erroPermissao } =
      await supabase.rpc("pode_importar_tipo", {
        p_tipo: "rh0034",
      });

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
