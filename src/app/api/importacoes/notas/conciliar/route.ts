import type { NextRequest } from "next/server";

import {
  ambienteAuthPilotoSelecionado,
  COOKIE_AUTH_PILOTO,
  obterContextoAuthPilotoServidor,
} from "@/lib/supabase/contexto-auth-piloto-servidor";

import {
  respostaAuthPiloto,
} from "@/lib/supabase/http-auth-piloto-servidor";

import {
  requisicaoNotasPilotoAutorizada,
} from "@/lib/supabase/leitura-notas-piloto-servidor";

import {
  importacaoPilotoConfigurada,
  consultarConfirmacaoPilotoServidor,
} from "@/lib/supabase/importacoes-notas-piloto-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {

  if (
    !ambienteAuthPilotoSelecionado() ||
    !requisicaoNotasPilotoAutorizada(request) ||
    process.env.EXCELENCIA_NOTAS_HTTP_CONFIRMACAO_PILOTO_ENABLED !== "true" ||
    !importacaoPilotoConfigurada("confirmacao")
  ) {
    return respostaAuthPiloto({
      erro: "Conciliacao indisponivel.",
      permiteReenvio: false,
    }, 403);
  }

  const parametros =
    request.nextUrl.searchParams;

  const identificadores =
    parametros.getAll("preparacaoId");

  if (
    identificadores.length !== 1 ||
    !/^[a-f0-9]{32}$/.test(identificadores[0]) ||
    [...parametros.keys()].some(
      chave => chave !== "preparacaoId"
    )
  ) {
    return respostaAuthPiloto({
      erro: "Identificador invalido.",
      permiteReenvio: false,
    }, 422);
  }

  // Um POST vazio pode possuir ReadableStream.
  // Rejeitar conteudo efetivo, nao a existencia do stream.

  const tamanho = request.headers.get("content-length");

  if (
    tamanho !== null &&
    tamanho !== "0"
  ) {
    return respostaAuthPiloto({
      erro: "Corpo de requisicao nao permitido.",
      permiteReenvio: false,
    }, 400);
  }

  if (request.body !== null) {

    const leitor = request.body.getReader();

    let timer: ReturnType<typeof setTimeout> | undefined;

    try {

      const prazo = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Tempo limite")),
          3000
        );
      });

      while (true) {

        const parte = await Promise.race([
          leitor.read(),
          prazo,
        ]);

        if (parte.done) break;

        if (parte.value.byteLength > 0) {
          return respostaAuthPiloto({
            erro: "Corpo de requisicao nao permitido.",
            permiteReenvio: false,
          }, 400);
        }
      }

    } catch {

      return respostaAuthPiloto({
        erro: "Corpo de requisicao invalido.",
        permiteReenvio: false,
      }, 400);

    } finally {

      if (timer !== undefined) clearTimeout(timer);

      void leitor.cancel().catch(() => undefined);
      leitor.releaseLock();
    }
  }

  try {

    const contexto =
      await obterContextoAuthPilotoServidor(
        request.cookies.get(COOKIE_AUTH_PILOTO)?.value
      );

    if (!contexto) {
      return respostaAuthPiloto({
        erro: "Autenticacao necessaria.",
        permiteReenvio: false,
      }, 401);
    }

    if (
      contexto.filiais.length === 0 ||
      !contexto.permissoes.includes(
        "Importações:Visualizar"
      )
    ) {
      return respostaAuthPiloto({
        erro: "Consulta nao autorizada.",
        permiteReenvio: false,
      }, 403);
    }

    const resultado =
      await consultarConfirmacaoPilotoServidor({
        preparacaoId: identificadores[0],
        usuarioId: contexto.usuarioId,
      });

    return respostaAuthPiloto(
      resultado,
      200
    );

  } catch (erro: unknown) {

    const codigo =
      typeof erro === "object" &&
      erro !== null &&
      "code" in erro
        ? erro.code
        : undefined;

    if (codigo === "42501") {
      return respostaAuthPiloto({
        erro: "Preparacao indisponivel ou nao autorizada.",
        permiteReenvio: false,
      }, 403);
    }

    return respostaAuthPiloto({
      erro: "Resultado temporariamente indisponivel.",
      resultadoDefinitivo: false,
      necessitaConciliacao: true,
      permiteReenvio: false,
    }, 503);
  }
}
