import { NextResponse, type NextRequest } from "next/server";

import {
  obterContextoCorporativo,
} from "@/lib/supabase/autorizacao-servidor";

import {
  criarClienteAutenticadoServidor,
  verificarUsuarioSupabase,
} from "@/lib/supabase/sessao-servidor";

import {
  confirmacaoCiHabilitada,
  confirmarNotasServidor,
} from "@/lib/supabase/confirmacao-notas-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const LIMITE = 10 * 1024 * 1024;

const TIPOS = new Set([
  "produtividade",
  "dirigibilidade",
  "jornada",
  "treinamentos",
]);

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

async function lerLimitado(request: NextRequest) {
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

      if (total > LIMITE) {
        throw new Error("Limite excedido.");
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

// Confirmacao candidata: somente CI descartavel.
// Fora desse ambiente, o bloqueio acontece
// antes de qualquer leitura de sessao ou arquivo.

export async function POST(request: NextRequest) {
  if (!confirmacaoCiHabilitada()) {
    return responder({
      erro: "Confirmação de notas desabilitada.",
      podeConfirmar: false,
      gravacaoExecutada: false,
    }, 403);
  }

  const preparacaoId =
    request.nextUrl.searchParams.get("preparacaoId");

  if (
    !preparacaoId ||
    !/^[a-f0-9]{32}$/.test(preparacaoId)
  ) {
    return responder({
      erro: "Identificador de preparação inválido.",
      gravacaoExecutada: false,
    }, 422);
  }

  const tipo = request.nextUrl.searchParams.get("tipo");
  const arquivoNome = request.nextUrl.searchParams.get("arquivo");

  if (!tipo || !TIPOS.has(tipo)) {
    return responder({ erro: "Pilar inválido." }, 422);
  }

  if (
    !arquivoNome ||
    arquivoNome.length > 200 ||
    arquivoNome !== arquivoNome.trim() ||
    arquivoNome.startsWith(".") ||
    arquivoNome.includes("/") ||
    arquivoNome.includes("\\") ||
    /[\x00-\x1f\x7f]/.test(arquivoNome) ||
    !/\.xlsx$/i.test(arquivoNome)
  ) {
    return responder({ erro: "Nome de arquivo inválido." }, 422);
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
      !Array.isArray(contexto.filiais) ||
      contexto.filiais.length === 0
    ) {
      return responder({
        erro: "Acesso corporativo não autorizado.",
      }, 403);
    }

    const cliente = await criarClienteAutenticadoServidor();

    const { data: autorizado, error } = await cliente.rpc(
      "pode_importar_tipo",
      { p_tipo: tipo }
    );

    if (error || autorizado !== true) {
      return responder({
        erro: "Importação não autorizada.",
      }, 403);
    }

    // Chave exclusiva do servidor. Sem chave valida,
    // a preparacao e bloqueada por padrao.
    const chaveHex =
      process.env.EXCELENCIA_NOTAS_HMAC_KEY_HEX;

    if (
      !chaveHex ||
      !/^[a-f0-9]{64}$/i.test(chaveHex)
    ) {
      return responder({
        erro: "Integridade da preparacao indisponivel.",
        podeConfirmar: false,
        gravacaoExecutada: false,
      }, 503);
    }

    const chave = Buffer.from(chaveHex, "hex");

    const contentType = request.headers
      .get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();

    if (contentType !== MIME) {
      return responder({
        erro: "Formato não permitido.",
      }, 415);
    }

    const tamanho = request.headers.get("content-length");

    if (
      tamanho !== null &&
      (!/^[0-9]+$/.test(tamanho) ||
        !Number.isSafeInteger(Number(tamanho)) ||
        Number(tamanho) > LIMITE)
    ) {
      return responder({
        erro: "Tamanho inválido.",
      }, 413);
    }

    let buffer: Buffer;

    try {
      buffer = await lerLimitado(request);
    } catch {
      return responder({
        erro: "Arquivo vazio ou acima de 10 MB.",
      }, 413);
    }

    const {
      orquestrarPreparacaoConfirmacaoNotas,
    } = require(
      "../../../../../../scripts/importacoes/orquestrar-preparacao-confirmacao-notas.cjs"
    ) as {
      orquestrarPreparacaoConfirmacaoNotas: (
        argumentos: {
          cliente: unknown;
          filiaisAutorizadas: string[];
          tipo: string;
          buffer: Buffer;
          arquivoNome: string;
          contentType: string;
        }
      ) => Promise<{
        tipo: string;
        quantidade: number;
        novasPotenciais: number;
        sha256: string;
        arquivoNome: string;
        registros: Array<{
          linha: number;
          colaboradorId: string;
          filialId: string;
          competencia: string;
          segmento: string;
          nota: number;
          fonteDirigibilidade: string | null;
        }>;
        somentePreparacao: true;
        prontoParaRevalidacaoTransacional: true;
        necessitaAutorizacaoTransacional: true;
        comparacaoNotasVisiveisConcluida: boolean;
        coberturaGlobalVerificada: false;
        necessitaRevalidacaoTransacional: true;
        podeGravar: false;
        gravacaoExecutada: false;
      }>;
    };

    try {
      const resultado =
        await orquestrarPreparacaoConfirmacaoNotas({
          cliente,
          filiaisAutorizadas: contexto.filiais,
          tipo,
          buffer,
          arquivoNome,
          contentType: MIME,
        });

      if (
        resultado.tipo !== tipo ||
        !Number.isSafeInteger(resultado.quantidade) ||
        resultado.quantidade < 1 ||
        resultado.novasPotenciais !== resultado.quantidade ||
        !/^[a-f0-9]{64}$/.test(resultado.sha256) ||
        resultado.comparacaoNotasVisiveisConcluida !== true ||
        resultado.coberturaGlobalVerificada !== false ||
        resultado.necessitaRevalidacaoTransacional !== true ||
        resultado.podeGravar !== false ||
        resultado.gravacaoExecutada !== false
      ) {
        throw new Error("Resultado inconsistente.");
      }

      // Nenhum registro, hash ou HMAC recebido
      // do navegador. Todos os parametros de
      // integridade sao reconstruidos no servidor.

      try {
        const confirmacao =
          await confirmarNotasServidor({
            preparacaoId,
            usuarioId: usuario.id,
            buffer,
            lote: resultado,
            chave,
          });

        return responder({
          tipo,
          preparacaoId: confirmacao.preparacaoId,
          importacaoId: confirmacao.importacaoId,
          inseridos: confirmacao.inseridos,
          preparacaoConsumida: true,
          gravacaoExecutada: true,
        }, 200);

      } catch (erro: unknown) {
        const codigo =
          typeof erro === "object" &&
          erro !== null &&
          "code" in erro
            ? erro.code
            : undefined;

        // Uma falha no COMMIT pode deixar o
        // resultado indeterminado. Nao afirmar
        // gravacaoExecutada=false nessa situacao.

        if (
          codigo === "CONFIRMACAO_INDETERMINADA"
        ) {
          return responder({
            erro: "Resultado da confirmação indeterminado.",
            resultadoIndeterminado: true,
            necessitaConciliacao: true,
          }, 503);
        }

        if (codigo === "42501") {
          return responder({
            erro: "Preparação indisponível ou não autorizada.",
            gravacaoExecutada: false,
          }, 403);
        }

        if (codigo === "22023") {
          return responder({
            erro: "Preparação inválida, expirada ou divergente.",
            gravacaoExecutada: false,
          }, 422);
        }

        if (codigo === "23505") {
          return responder({
            erro: "Conflito na confirmação das notas.",
            gravacaoExecutada: false,
          }, 409);
        }

        return responder({
          erro: "Confirmação temporariamente indisponível.",
          necessitaConciliacao: true,
        }, 503);
      }

    } catch {
      return responder({
        erro: "Lote não elegível para confirmação integral.",
        gravacaoExecutada: false,
      }, 422);
    }
  } catch {
    return responder({
      erro: "Não foi possível autorizar a confirmação.",
      gravacaoExecutada: false,
    }, 503);
  }
}
