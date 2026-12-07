import { NextResponse, type NextRequest } from "next/server";

import {
  obterContextoCorporativo,
} from "@/lib/supabase/autorizacao-servidor";

import {
  identidadeImportacaoNotas,
  executarConsultaImportacao,
  requisicaoNotasPilotoAutorizada,
} from "@/lib/supabase/leitura-notas-piloto-servidor";

import {
  ambienteAuthPilotoSelecionado,
} from "@/lib/supabase/contexto-auth-piloto-servidor";

import {
  persistirPreparacaoServidor,
} from "@/lib/supabase/persistencia-preparacao-servidor";

import {
  importacaoPilotoConfigurada,
  persistirPreparacaoPilotoServidor,
} from "@/lib/supabase/importacoes-notas-piloto-servidor";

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

export async function POST(request: NextRequest) {

  if (!requisicaoNotasPilotoAutorizada(request)) {
    return responder({
      erro: "Requisicao piloto nao autorizada.",
      gravacaoExecutada: false,
    }, 403);
  }
  if (
    process.env.EXCELENCIA_AUTH_GUARD_ENABLED !== "true" ||
    process.env.EXCELENCIA_IMPORTACOES_NOTAS_PREPARACAO_ENABLED !== "true"
  ) {
    return responder({
      erro: "Preparação de notas desabilitada.",
      podeConfirmar: false,
      gravacaoExecutada: false,
    }, 403);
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
    const usuario =
      await identidadeImportacaoNotas(request);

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

    if (
      ambienteAuthPilotoSelecionado() &&
      !contexto.permissoes.includes("Importações:Visualizar")
    ) {
      return responder({
        erro: "Importacao nao autorizada.",
      }, 403);
    }

    return await executarConsultaImportacao({
      usuarioId: usuario.id,
      contexto,
    }, async cliente => {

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

      const {
        criarVinculoPreparacaoNotas,
        verificarVinculoPreparacaoNotas,
      } = require(
        "../../../../../../scripts/importacoes/vincular-preparacao-notas.cjs"
      ) as {
        criarVinculoPreparacaoNotas: (
          entrada: {
            usuarioId: string;
            buffer: Buffer;
            lote: typeof resultado;
            chave: Buffer;
          }
        ) => Record<string, unknown>;
        verificarVinculoPreparacaoNotas: (
          vinculo: Record<string, unknown>,
          entrada: {
            usuarioId: string;
            buffer: Buffer;
            lote: typeof resultado;
            chave: Buffer;
          }
        ) => {
          integridadeLocalVerificada: true;
          coberturaGlobalVerificada: false;
          necessitaRevalidacaoTransacional: true;
          podeGravar: false;
          gravacaoExecutada: false;
        };
      };

      const entradaIntegridade = {
        usuarioId: usuario.id,
        buffer,
        lote: resultado,
        chave,
      };

      const vinculo = criarVinculoPreparacaoNotas(
        entradaIntegridade
      );

      const verificacao = verificarVinculoPreparacaoNotas(
        vinculo,
        entradaIntegridade
      );

      if (
        verificacao.integridadeLocalVerificada !== true ||
        verificacao.coberturaGlobalVerificada !== false ||
        verificacao.necessitaRevalidacaoTransacional !== true ||
        verificacao.podeGravar !== false ||
        verificacao.gravacaoExecutada !== false
      ) {
        throw new Error("Integridade inconsistente.");
      }

      if (ambienteAuthPilotoSelecionado()) {

        if (!importacaoPilotoConfigurada("preparacao")) {
          return responder({
            erro: "Persistencia piloto indisponivel.",
            podeConfirmar: false,
            gravacaoExecutada: false,
          }, 503);
        }

        try {

          const persistencia =
            await persistirPreparacaoPilotoServidor({
              vinculo,
              usuarioId: usuario.id,
              chave,
            });

          return responder({
            tipo,
            quantidade: resultado.quantidade,
            novasPotenciais: resultado.novasPotenciais,
            sha256: resultado.sha256,
            integridadeLocalVerificada: true,
            coberturaGlobalVerificada: false,
            necessitaRevalidacaoTransacional: true,
            preparacaoId: persistencia.identificador,
            expiraEm: persistencia.expiraEm,
            persistenciaConfirmada: true,
            podeConfirmar: false,
            gravacaoExecutada: false,
            aviso:
              "Preparacao registrada no piloto. Confirmacao ainda bloqueada.",
          }, 200);

        } catch {

          return responder({
            erro: "Persistencia piloto indisponivel.",
            podeConfirmar: false,
            necessitaConciliacao: true,
          }, 503);
        }
      }

      // Persistencia candidata: somente CI descartavel.
      // A identidade vem da sessao verificada.
      // Nunca aceitar envelope ou vinculo do navegador.
      if (
        process.env.EXCELENCIA_NOTAS_PERSISTENCIA_CI === "true"
      ) {
        try {
          const persistencia =
            await persistirPreparacaoServidor({
              vinculo,
              usuarioId: usuario.id,
              chave,
            });

          return responder({
            tipo,
            quantidade: resultado.quantidade,
            novasPotenciais: resultado.novasPotenciais,
            sha256: resultado.sha256,
            integridadeLocalVerificada: true,
            coberturaGlobalVerificada: false,
            necessitaRevalidacaoTransacional: true,
            preparacaoId: persistencia.identificador,
            expiraEm: persistencia.expiraEm,
            persistenciaConfirmada: true,
            podeConfirmar: false,
            gravacaoExecutada: false,
            aviso:
              "Preparação registrada. Confirmação permanece desabilitada.",
          }, 200);
        } catch {
          return responder({
            erro: "Persistência da preparação indisponível.",
            podeConfirmar: false,
            gravacaoExecutada: false,
          }, 503);
        }
      }

      // O vinculo e verificado apenas no servidor.
      // Nao devolver assinatura, usuarioId ou registros.
      return responder({
        tipo,
        quantidade: resultado.quantidade,
        novasPotenciais: resultado.novasPotenciais,
        sha256: resultado.sha256,
        integridadeLocalVerificada: true,
        coberturaGlobalVerificada: false,
        necessitaRevalidacaoTransacional: true,
        podeConfirmar: false,
        gravacaoExecutada: false,
        aviso:
          "Preparação somente leitura. A confirmação transacional permanece desabilitada.",
      }, 200);
    } catch {
      return responder({
        erro: "Lote não elegível para preparação integral.",
        podeConfirmar: false,
        gravacaoExecutada: false,
      }, 422);
    }
    });
  } catch {
    return responder({
      erro: "Não foi possível autorizar a preparação.",
      podeConfirmar: false,
      gravacaoExecutada: false,
    }, 503);
  }
}
