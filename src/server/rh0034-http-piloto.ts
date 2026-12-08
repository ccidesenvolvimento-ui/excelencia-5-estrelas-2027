import "server-only";

import {
  type NextRequest,
} from "next/server";

import { createHash } from "node:crypto";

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

type Operacao =
  "preparar" | "confirmar" | "conciliar";

type Contexto = NonNullable<
  Awaited<
    ReturnType<typeof obterContextoAuthPilotoServidor>
  >
>;

const LIMITE_XLSX = 15 * 1024 * 1024;

const TIPO_XLSX =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const HEX32 = /^[a-f0-9]{32}$/;
const HEX64 = /^[a-f0-9]{64}$/;

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class FalhaHttp extends Error {
  constructor(
    readonly status: number,
    mensagem: string
  ) {
    super(mensagem);
  }
}

function ambienteValido(
  operacao: Operacao
): boolean {

  if (
    !ambienteAuthPilotoSelecionado() ||
    !ambienteHttpAuthPilotoValido() ||
    process.env.EXCELENCIA_RH0034_HTTP_PILOTO_ENABLED !== "true" ||
    process.env.EXCELENCIA_RH0034_OPERACIONAL_HTTP_ENABLED !== "true" ||
    process.env.EXCELENCIA_RH0034_CONFIRMACAO_ENABLED !== "false" ||
    process.env.EXCELENCIA_RH0034_HOMOLOGACAO_SQL !== "true"
  ) {
    return false;
  }

  if (
    operacao === "confirmar" &&
    (
      process.env.EXCELENCIA_RH0034_PERSISTENCIA_LAB !== "true" ||
      process.env.EXCELENCIA_RH0034_GRAVACAO_HTTP_PILOTO_ENABLED !== "true"
    )
  ) {
    return false;
  }

  return true;
}

function obterChave(): string {

  const chave =
    process.env.EXCELENCIA_RH0034_HMAC_KEY;

  if (
    typeof chave !== "string" ||
    !HEX64.test(chave) ||
    chave === process.env.EXCELENCIA_PILOTO_PG_RH0034_PASSWORD ||
    chave === process.env.EXCELENCIA_PILOTO_PG_LEITOR_PASSWORD
  ) {
    throw new FalhaHttp(
      503,
      "Configuração RH0034 indisponível."
    );
  }

  return chave;
}

async function autorizar(
  request: NextRequest
): Promise<Contexto> {

  const contexto =
    await obterContextoAuthPilotoServidor(
      request.cookies.get(COOKIE_AUTH_PILOTO)?.value
    );

  if (!contexto) {
    throw new FalhaHttp(
      401,
      "Autenticação necessária."
    );
  }

  if (
    contexto.administrador !== true ||
    !UUID.test(contexto.usuarioId) ||
    !contexto.permissoes.includes("RH0034:Visualizar") ||
    contexto.filiais.length === 0 ||
    contexto.filiais.length > 10000 ||
    !contexto.filiais.every(id => UUID.test(id)) ||
    new Set(contexto.filiais).size !== contexto.filiais.length
  ) {
    throw new FalhaHttp(
      403,
      "Acesso RH0034 não autorizado."
    );
  }

  return contexto;
}

async function reautorizar(
  request: NextRequest,
  anterior: Contexto
): Promise<Contexto> {

  const atual = await autorizar(request);

  if (
    atual.usuarioId !== anterior.usuarioId ||
    JSON.stringify([...atual.filiais].sort()) !==
      JSON.stringify([...anterior.filiais].sort())
  ) {
    throw new FalhaHttp(
      403,
      "Identidade ou escopo alterado. Refaça a preparação."
    );
  }

  return atual;
}

async function receberBytes(
  request: NextRequest,
  tipoEsperado: string,
  limite: number
): Promise<Buffer> {

  const tipo =
    request.headers.get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();

  if (tipo !== tipoEsperado) {
    throw new FalhaHttp(
      415,
      "Formato não permitido."
    );
  }

  const tamanho =
    request.headers.get("content-length");

  if (
    tamanho !== null &&
    (
      !/^\d+$/.test(tamanho) ||
      Number(tamanho) > limite
    )
  ) {
    throw new FalhaHttp(
      413,
      "Tamanho acima do limite."
    );
  }

  const leitor = request.body?.getReader();

  if (!leitor) {
    throw new FalhaHttp(
      422,
      "Conteúdo ausente."
    );
  }

  const partes: Uint8Array[] = [];
  let total = 0;

  try {

    while (true) {

      const { done, value } =
        await leitor.read();

      if (done) break;

      total += value.byteLength;

      if (total > limite) {
        throw new FalhaHttp(
          413,
          "Tamanho acima do limite."
        );
      }

      partes.push(value);
    }

  } finally {

    await leitor.cancel().catch(
      () => undefined
    );

    leitor.releaseLock();
  }

  if (total === 0) {
    throw new FalhaHttp(
      422,
      "Conteúdo vazio."
    );
  }

  return Buffer.concat(partes, total);
}

async function receberXlsx(
  request: NextRequest
): Promise<Buffer> {

  const arquivo =
    await receberBytes(
      request,
      TIPO_XLSX,
      LIMITE_XLSX
    );

  if (
    arquivo.length < 4 ||
    arquivo.subarray(0, 4).toString("hex") !==
      "504b0304"
  ) {
    throw new FalhaHttp(
      422,
      "Estrutura XLSX inválida."
    );
  }

  return arquivo;
}

async function receberReferencia(
  request: NextRequest
): Promise<{
  preparacaoId: string;
  arquivoSha256: string;
}> {

  const bytes =
    await receberBytes(
      request,
      "application/json",
      2048
    );

  let dados: unknown;

  try {
    dados = JSON.parse(bytes.toString("utf8"));
  } catch {
    throw new FalhaHttp(
      422,
      "Consulta de conciliação inválida."
    );
  }

  if (
    !dados ||
    typeof dados !== "object" ||
    Array.isArray(dados)
  ) {
    throw new FalhaHttp(
      422,
      "Consulta de conciliação inválida."
    );
  }

  const entrada =
    dados as Record<string, unknown>;

  if (
    Object.keys(entrada).length !== 2 ||
    typeof entrada.preparacaoId !== "string" ||
    !HEX32.test(entrada.preparacaoId) ||
    typeof entrada.arquivoSha256 !== "string" ||
    !HEX64.test(entrada.arquivoSha256)
  ) {
    throw new FalhaHttp(
      422,
      "Referência de conciliação inválida."
    );
  }

  return {
    preparacaoId: entrada.preparacaoId,
    arquivoSha256: entrada.arquivoSha256,
  };
}

export async function executarRh0034HttpPiloto(
  request: NextRequest,
  operacao: Operacao
) {

  if (
    request.method !== "POST" ||
    !ambienteValido(operacao) ||
    !origemPilotoValida(request)
  ) {
    return respostaAuthPiloto({
      erro: "Operação RH0034 desabilitada ou não autorizada.",
    }, 403);
  }

  try {

    const anterior = await autorizar(request);

    if (operacao === "conciliar") {

      const referencia =
        await receberReferencia(request);

      const contexto =
        await reautorizar(request, anterior);

      const {
        conciliarRh0034Piloto,
      } = require(
        "../../scripts/rh0034/conciliar-confirmacao-piloto.cjs"
      );

      const resultado =
        await conciliarRh0034Piloto({
          contexto,
          ...referencia,
        });

      return respostaAuthPiloto({
        ...resultado,
        reenvioAutomaticoPermitido: false,
      });
    }

    const chave = obterChave();

    const buffer = await receberXlsx(request);

    const contexto =
      await reautorizar(request, anterior);

    const arquivoSha256 =
      createHash("sha256")
        .update(buffer)
        .digest("hex");

    if (operacao === "preparar") {

      const {
        prepararRh0034ComCatalogo,
      } = require(
        "../../scripts/rh0034/preparacao-cadastral-piloto.cjs"
      );

      const resultado =
        await prepararRh0034ComCatalogo({
          contexto,
          buffer,
          chave,
        });

      await reautorizar(request, contexto);

      if (
        typeof resultado.comprovante !== "string" ||
        resultado.comprovante.length > 4096 ||
        !HEX32.test(resultado.preparacaoId) ||
        !Number.isSafeInteger(resultado.expiraEm) ||
        Date.now() >= resultado.expiraEm ||
        resultado.gravacaoExecutada !== false ||
        resultado.podeConfirmar !== false ||
        resultado.comparacao?.bloqueados !== 0 ||
        resultado.comparacao?.conflitosManuais !== 0
      ) {
        throw new FalhaHttp(
          503,
          "Preparação inconsistente."
        );
      }

      return respostaAuthPiloto({

        estado: "preparada",

        preparacaoId: resultado.preparacaoId,

        comprovante: resultado.comprovante,

        arquivoSha256,

        expiraEm: resultado.expiraEm,

        quantidade: resultado.quantidade,

        comparacao: resultado.comparacao,

        coberturaGlobalVerificada: false,

        confirmacaoDisponivel:
          ambienteValido("confirmar"),

        gravacaoExecutada: false,

        reenvioAutomaticoPermitido: false,

      });
    }

    const comprovante =
      request.headers.get(
        "x-rh0034-comprovante"
      );

    if (
      typeof comprovante !== "string" ||
      comprovante.length > 4096 ||
      !/^[A-Za-z0-9_-]+\.[a-f0-9]{64}$/.test(
        comprovante
      )
    ) {
      throw new FalhaHttp(
        422,
        "Comprovante de preparação inválido."
      );
    }

    if (!ambienteValido("confirmar")) {
      throw new FalhaHttp(
        403,
        "Confirmação RH0034 desabilitada."
      );
    }

    const {
      confirmarRh0034PersistentePiloto,
    } = require(
      "../../scripts/rh0034/confirmacao-persistente-piloto.cjs"
    );

    try {

      const resultado =
        await confirmarRh0034PersistentePiloto({
          contexto,
          buffer,
          comprovante,
          chave,
        });

      return respostaAuthPiloto({
        ...resultado,
        reenvioAutomaticoPermitido: false,
      });

    } catch (erro) {

      const falha = erro as {
        resultadoDesconhecido?: boolean;
        fase?: string;
        code?: string;
      };

      if (
        falha.resultadoDesconhecido === true
      ) {
        return respostaAuthPiloto({
          estado: "resultado_desconhecido",
          confirmacaoComprovada: false,
          reenvioAutomaticoPermitido: false,
          erro: "Consulte a conciliação antes de prosseguir.",
        }, 503);
      }

      if (falha.code === "42501") {
        return respostaAuthPiloto({
          erro: "Autorização RH0034 recusada.",
          reenvioAutomaticoPermitido: false,
        }, 403);
      }

      if (
        falha.fase === "revalidacao" ||
        falha.code === "23505" ||
        falha.code === "23514" ||
        falha.code === "55P03" ||
        falha.code === "P0002" ||
        falha.code === "22023"
      ) {
        return respostaAuthPiloto({
          estado: "recusada",
          erro: "Preparação desatualizada, conflito ou duplicidade. Verifique a conciliação e refaça a preparação quando necessário.",
          reenvioAutomaticoPermitido: false,
        }, 409);
      }

      return respostaAuthPiloto({
        estado: "resultado_desconhecido",
        erro: "Não foi possível concluir a confirmação. Consulte a conciliação.",
        reenvioAutomaticoPermitido: false,
      }, 503);
    }

  } catch (erro) {

    if (erro instanceof FalhaHttp) {
      return respostaAuthPiloto({
        erro: erro.message,
        reenvioAutomaticoPermitido: false,
      }, erro.status);
    }

    return respostaAuthPiloto({
      erro: "Não foi possível concluir a operação RH0034.",
      reenvioAutomaticoPermitido: false,
    }, 503);
  }
}
