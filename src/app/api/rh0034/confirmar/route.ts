import { createHash } from "node:crypto";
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
} from "@/lib/supabase/contexto-auth-piloto-servidor";

import {
  executarRh0034HttpPiloto,
} from "@/server/rh0034-http-piloto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LIMITE_BYTES = 15 * 1024 * 1024;
const TIPO_XLSX =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

type Registro = {
  linha: number;
  coligada: string;
  filial: string;
  chapa: string;
  nome: string;
  funcao: string;
  cargo: string;
  secao: string;
  situacao: string;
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

async function receberArquivo(request: NextRequest) {
  if (!request.body) {
    throw new Error("Arquivo ausente.");
  }

  const reader = request.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      total += value.byteLength;

      if (total > LIMITE_BYTES) {
        throw new Error("Limite excedido.");
      }

      partes.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }

  if (!total) {
    throw new Error("Arquivo vazio.");
  }

  return Buffer.concat(partes, total);
}

export async function POST(request: NextRequest) {

  // No piloto nunca utilizar o RPC legado.
  if (ambienteAuthPilotoSelecionado()) {
    return executarRh0034HttpPiloto(
      request,
      "confirmar"
    );
  }


  // Habilitacao independente, nunca ativada pelo simples deploy.
  if (
    process.env.EXCELENCIA_AUTH_GUARD_ENABLED !== "true" ||
    process.env.EXCELENCIA_RH0034_CONFIRMACAO_ENABLED !== "true"
  ) {
    return responder({
      erro: "Confirmação RH0034 desabilitada.",
    }, 403);
  }

  try {
    const usuario = await verificarUsuarioSupabase();

    if (!usuario) {
      return responder({
        erro: "Autenticação necessária.",
      }, 401);
    }

    const contexto = await obterContextoCorporativo();

    if (
      !contexto ||
      contexto.usuarioId !== usuario.id ||
      !contexto.administrador ||
      contexto.filiais.length === 0
    ) {
      return responder({
        erro: "Acesso não autorizado.",
      }, 403);
    }

    const supabase = await criarClienteAutenticadoServidor();

    const permissao = await supabase.rpc(
      "pode_importar_tipo",
      { p_tipo: "rh0034" }
    );

    if (permissao.error || permissao.data !== true) {
      return responder({
        erro: "Importação não autorizada.",
      }, 403);
    }

    const tipo = request.headers
      .get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();

    if (tipo !== TIPO_XLSX) {
      return responder({
        erro: "Formato não permitido.",
      }, 415);
    }

    const tamanho = request.headers.get("content-length");

    if (
      tamanho !== null &&
      (!/^[0-9]+$/.test(tamanho) ||
        Number(tamanho) > LIMITE_BYTES)
    ) {
      return responder({
        erro: "Arquivo acima do limite.",
      }, 413);
    }

    let arquivo: Buffer;

    try {
      arquivo = await receberArquivo(request);
    } catch {
      return responder({
        erro: "Arquivo vazio ou acima de 15 MB.",
      }, 413);
    }

    if (
      arquivo.length < 4 ||
      arquivo.subarray(0, 4).toString("hex") !== "504b0304"
    ) {
      return responder({
        erro: "Estrutura XLSX inválida.",
      }, 422);
    }

    const {
      processarXlsxRh0034,
    } = require("../../../../../scripts/rh0034/processar-xlsx.cjs") as {
      processarXlsxRh0034: (
        buffer: Buffer
      ) => Promise<{
        linhasValidas: number;
        linhasComErro: number;
        registros: Registro[];
      }>;
    };

    let resultado;

    try {
      resultado = await processarXlsxRh0034(arquivo);
    } catch {
      return responder({
        erro: "Falha na validação da RH0034.",
      }, 422);
    }

    if (
      resultado.linhasComErro !== 0 ||
      resultado.linhasValidas === 0 ||
      resultado.linhasValidas !== resultado.registros.length
    ) {
      return responder({
        erro: "Corrija os erros da planilha antes de confirmar.",
      }, 422);
    }

    const {
      carregarCatalogosCorporativosRh0034,
    } = require("../../../../../scripts/rh0034/carregar-catalogos-corporativos.cjs");

    const {
      compararCadastroRh0034,
    } = require("../../../../../scripts/rh0034/comparar-cadastro.cjs");

    let comparacao;

    try {
      const catalogos =
        await carregarCatalogosCorporativosRh0034(
          supabase,
          contexto.filiais
        );

      if (
        catalogos.paginasCompletas !== true ||
        catalogos.somenteLeitura !== true ||
        catalogos.coberturaGlobalVerificada !== false
      ) {
        throw new Error("Catálogo incompleto.");
      }

      comparacao = compararCadastroRh0034(
        resultado.registros,
        catalogos.empresas,
        catalogos.filiais,
        catalogos.colaboradores,
        catalogos.filiaisAutorizadas
      );
    } catch {
      return responder({
        erro: "Comparação não pôde ser concluída.",
      }, 503);
    }

    if (
      comparacao.totalAnalisado !== resultado.linhasValidas ||
      comparacao.bloqueados !== 0 ||
      comparacao.conflitosManuais !== 0 ||
      comparacao.gravacaoExecutada !== false
    ) {
      return responder({
        erro: "Há bloqueios que impedem a confirmação.",
      }, 409);
    }

    const hash = createHash("sha256")
      .update(arquivo)
      .digest("hex");

    // O SQL revalida toda identidade e filial, inclusive
    // registros ocultos pela RLS e atualizacoes concorrentes.
    const { data, error } = await supabase.rpc(
      "confirmar_importacao_rh0034",
      {
        p_registros: resultado.registros.map(r => ({
          coligada: r.coligada,
          filial: r.filial,
          chapa: r.chapa,
          nome: r.nome,
          funcao: r.funcao,
          secao: r.secao,
          situacao: r.situacao,
        })),
        p_arquivo_nome: "RH0034.xlsx",
        p_sha256: hash,
      }
    );

    if (error) {
      // Nunca devolver detalhes internos do banco.
      return responder({
        erro: "Confirmação recusada. Refaça a prévia e verifique conflitos ou duplicidades.",
      }, 409);
    }

    if (
      !data ||
      typeof data !== "object" ||
      data.gravacaoExecutada !== true ||
      !Number.isSafeInteger(data.inseridos) ||
      !Number.isSafeInteger(data.atualizados) ||
      !Number.isSafeInteger(data.inalterados) ||
      typeof data.importacaoId !== "string"
    ) {
      return responder({
        erro: "Não foi possível verificar a confirmação.",
      }, 503);
    }

    return responder({
      importacaoId: data.importacaoId,
      inseridos: data.inseridos,
      atualizados: data.atualizados,
      inalterados: data.inalterados,
      gravacaoExecutada: true,
    }, 200);
  } catch {
    return responder({
      erro: "Não foi possível concluir a confirmação.",
    }, 503);
  }
}
