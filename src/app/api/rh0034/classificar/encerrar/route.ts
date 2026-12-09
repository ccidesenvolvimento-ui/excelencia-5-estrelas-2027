import "server-only";

import {
  validarVinculoClassificacaoHttp
} from "@/server/vinculo-classificacao-http-piloto";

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

function ambientePermitido(): boolean {

  return (
    ambienteAuthPilotoSelecionado() &&
    ambienteHttpAuthPilotoValido() &&
      process.env.EXCELENCIA_RH0034_CLASSIFICACAO_INTEGRACAO_HOMOLOGADA
        === "true" &&
    process.env.EXCELENCIA_RH0034_HTTP_PILOTO_ENABLED
      === "true" &&
    process.env.EXCELENCIA_RH0034_CLASSIFICACAO_PREVIA_ENABLED
      === "true" &&
    process.env.EXCELENCIA_RH0034_CLASSIFICACAO_PERSISTENCIA_LAB
      === "true" &&
      process.env.EXCELENCIA_RH0034_CLASSIFICACAO_VINCULO_LAB
        === "true" &&
      process.env.EXCELENCIA_RH0034_CLASSIFICACAO_ENCERRAMENTO_LAB
        === "true" &&
    process.env.EXCELENCIA_RH0034_CLASSIFICACAO_GRAVACAO_HTTP_ENABLED
      === "true" &&
    process.env.EXCELENCIA_RH0034_CONFIRMACAO_ENABLED
      === "false"
  );

}

async function lerEntrada(
  request: Request
): Promise<unknown> {

  const tipo =
    request.headers.get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();

  if (tipo !== "application/json") {
    throw new Error("Formato invalido.");
  }

  if (!request.body) {
    throw new Error("Corpo ausente.");
  }

  const leitor = request.body.getReader();

  const partes: Uint8Array[] = [];

  let total = 0;

  try {

    while (true) {

      const parte = await leitor.read();

      if (parte.done) break;

      total += parte.value.byteLength;

      if (total > 4096) {

        await leitor.cancel();

        throw new Error("Corpo excedido.");

      }

      partes.push(parte.value);

    }

  } finally {

    leitor.releaseLock();

  }

  return JSON.parse(
    Buffer.concat(partes).toString("utf8")
  );

}

function autorizado(
  contexto: Awaited<
    ReturnType<typeof obterContextoAuthPilotoServidor>
  >
): boolean {

  return Boolean(
    contexto &&
    contexto.administrador === true &&
    contexto.filiais.length > 0 &&
    contexto.permissoes.includes("RH0034:Visualizar") &&
    contexto.permissoes.includes("RH0034:Editar")
  );

}



export async function POST(
  request: NextRequest
) {

  if (
    !ambientePermitido() ||
    !origemPilotoValida(request)
  ) {
    return respostaAuthPiloto({
      erro: "Classificação indisponível."
    }, 403);
  }

  const token =
      request.cookies.get(COOKIE_AUTH_PILOTO)?.value;

  const accessToken = token;

  if (!accessToken) {
    return respostaAuthPiloto({
      erro: "Autenticação necessária."
    }, 401);
  }

  try {

    const contexto =
      await obterContextoAuthPilotoServidor(
        accessToken
      );

    if (!contexto) {
      return respostaAuthPiloto({
        erro: "Autenticação necessária."
      }, 401);
    }

    if (!autorizado(contexto)) {
      return respostaAuthPiloto({
        erro: "Classificação não autorizada."
      }, 403);
    }

    let entrada: unknown;

    let contextoVerificado: Awaited<
      ReturnType<typeof validarVinculoClassificacaoHttp>
    >["contextoVerificado"];

    try {

      entrada = await lerEntrada(request);

    } catch {

      return respostaAuthPiloto({
        erro: "Dados de classificação inválidos."
      }, 422);

    }

    const atualizado =
      await obterContextoAuthPilotoServidor(
        accessToken
      );

    if (
      !atualizado ||
      atualizado.usuarioId !== contexto.usuarioId ||
      !autorizado(atualizado)
    ) {
      return respostaAuthPiloto({
        erro: "Classificação não autorizada."
      }, 403);
    }



    try {

      const vinculo =
        await validarVinculoClassificacaoHttp({
          entrada,
          contexto: atualizado,
          finalidade: "recuperacao"
        });

      entrada = vinculo.entrada;

      contextoVerificado = vinculo.contextoVerificado;

    } catch {

      return respostaAuthPiloto({
        erro: "Comprovante inválido ou operação não autorizada.",
        reenvioAutomaticoPermitido: false
      }, 422);

    }

    const {
      prepararEncerramento,
      encerrarClassificacaoInicialPiloto
    } = require(
      "../../../../../../scripts/rh0034/encerrar-classificacao-piloto.cjs"
    );

    try {

      prepararEncerramento(entrada);

    } catch {

      return respostaAuthPiloto({
        erro: "Dados de encerramento inválidos.",
        reenvioAutomaticoPermitido: false
      }, 422);

    }

    try {

      const resultado =
        await encerrarClassificacaoInicialPiloto({
          accessToken,
          entrada,
          contextoVerificado
        });

      if (
        !resultado ||
        resultado.transacaoComprovada !== true ||
        resultado.resultadoDesconhecido !== false ||
        resultado.reenvioAutomaticoPermitido !== false
      ) {
        throw new Error("Encerramento não comprovado.");
      }

      return respostaAuthPiloto(resultado, 200);

    } catch (erro: unknown) {

      const falha = erro as {
        code?: string;
      };

      return respostaAuthPiloto({
        erro: "Encerramento indisponível.",
        reenvioAutomaticoPermitido: false
      }, falha.code === "42501" ? 403 : 503);

    }

  } catch {

    return respostaAuthPiloto({
      erro: "Encerramento indisponível.",
      reenvioAutomaticoPermitido: false
    }, 503);

  }

}
