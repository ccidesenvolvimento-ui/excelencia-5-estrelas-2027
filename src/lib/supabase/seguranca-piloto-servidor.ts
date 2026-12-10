import "server-only";

import type { NextRequest } from "next/server";

import {
  ambienteAuthPilotoSelecionado,
  COOKIE_AUTH_PILOTO,
  obterContextoAuthPilotoServidor,
} from "./contexto-auth-piloto-servidor";

import {
  ambienteHttpAuthPilotoValido,
  origemPilotoValida,
} from "./http-auth-piloto-servidor";

const MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const LIMITE = 10 * 1024 * 1024;

const UUID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

const ID = /^[a-f0-9]{32}$/;

const TIPOS = ["acidentes", "advertencias"] as const;

type Tipo = typeof TIPOS[number];

type Operacao =
  "contexto" | "preparar" | "confirmar" | "conciliar";

type Comprovante = {
  identificador: string;
  usuarioId: string;
  tipo: Tipo;
  empresaId: string;
  filialId: string;
  competencia: string;
  arquivoNome: string;
};

type EntradaPreparacao = {
  usuarioId: string;
  filiaisAutorizadas: string[];
  empresaId: string;
  filialId: string;
  competencia: string;
  tipo: Tipo;
  buffer: Buffer;
  arquivoNome: string;
};

type EntradaConsulta = {
  usuarioId: string;
  preparacaoId: string;
};

type Recibo = Record<string, unknown>;

const HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
};

function responder(dados: unknown, status = 200) {
  return Response.json(dados, {
    status,
    headers: HEADERS,
  });
}

function erro(mensagem: string, status: number) {
  return responder({ erro: mensagem }, status);
}

function habilitada(operacao: Operacao) {

  if (
    !ambienteAuthPilotoSelecionado() ||
    !ambienteHttpAuthPilotoValido() ||
    process.env.EXCELENCIA_AUTH_GUARD_ENABLED !== "true" ||
    process.env.EXCELENCIA_SEGURANCA_PILOTO_ENABLED !== "true" ||
    process.env.EXCELENCIA_SEGURANCA_GATEWAY_ENABLED !== "true" ||
    process.env.EXCELENCIA_SEGURANCA_HTTP_ENABLED !== "true"
  ) return false;

  if (
    operacao === "confirmar" &&
    process.env.EXCELENCIA_SEGURANCA_CONFIRMACAO_ENABLED !== "true"
  ) return false;

  return true;

}

function parametros(
  request: NextRequest,
  nomes: string[]
) {

  const busca = request.nextUrl.searchParams;

  const resultado: Record<string, string> = {};

  if ([...busca.keys()].length !== nomes.length) {
    return null;
  }

  for (const nome of nomes) {

    const valores = busca.getAll(nome);

    if (valores.length !== 1 || !valores[0]) {
      return null;
    }

    resultado[nome] = valores[0];

  }

  return resultado;

}

function nomeArquivoValido(nome: string) {

  return (
    nome.length >= 6 &&
    nome.length <= 200 &&
    nome === nome.trim() &&
    !nome.startsWith(".") &&
    !/[/\\\x00-\x1f\x7f]/.test(nome) &&
    /\.xlsx$/i.test(nome)
  );

}

async function lerXlsx(request: NextRequest) {

  if (
    request.headers.get("content-type")
      ?.split(";")[0].trim().toLowerCase() !== MIME
  ) throw new Error("FORMATO");

  const tamanho = request.headers.get("content-length");

  if (
    tamanho !== null &&
    (
      !/^[0-9]+$/.test(tamanho) ||
      !Number.isSafeInteger(Number(tamanho)) ||
      Number(tamanho) > LIMITE
    )
  ) throw new Error("TAMANHO");

  if (!request.body) throw new Error("TAMANHO");

  const leitor = request.body.getReader();

  const partes: Uint8Array[] = [];

  let total = 0;

  try {

    while (true) {

      const { done, value } = await leitor.read();

      if (done) break;

      total += value.byteLength;

      if (total > LIMITE) {
        throw new Error("TAMANHO");
      }

      partes.push(value);

    }

  } finally {

    await leitor.cancel().catch(() => undefined);

    leitor.releaseLock();

  }

  if (total < 4) throw new Error("TAMANHO");

  return Buffer.concat(partes, total);

}

function codigoErro(falha: unknown) {

  if (
    typeof falha === "object" &&
    falha !== null &&
    "code" in falha
  ) return String(falha.code);

  return "";

}

export async function atenderSegurancaPiloto(
  request: NextRequest,
  operacao: Operacao
) {

  if (!habilitada(operacao)) {
    return erro("Importação de Segurança indisponível.", 403);
  }

  if (
    operacao !== "contexto" &&
    !origemPilotoValida(request)
  ) {
    return erro("Origem não autorizada.", 403);
  }

  try {

    const contexto = await obterContextoAuthPilotoServidor(
      request.cookies.get(COOKIE_AUTH_PILOTO)?.value
    );

    if (!contexto) {
      return erro("Autenticação necessária.", 401);
    }

    if (
      contexto.administrador ||
      !contexto.permissoes.includes("Importações:Visualizar") ||
      contexto.filiais.length === 0
    ) {
      return erro("Importação não autorizada.", 403);
    }

    const tipos = TIPOS.filter(
      tipo => contexto.permissoes.includes(`importar:${tipo}`)
    );

    if (tipos.length === 0) {
      return erro("Fonte não autorizada.", 403);
    }

    if (operacao === "contexto") {

      if ([...request.nextUrl.searchParams.keys()].length) {
        return erro("Parâmetros inválidos.", 422);
      }

      const { executarLeituraPiloto } = require(
        "../../../scripts/importacoes/transacao-leitura-piloto.cjs"
      ) as {

        executarLeituraPiloto: (entrada: {
          usuarioId: string;
          executar: (cliente: {
            from: (tabela: string) => {
              select: (colunas: string) => {
                order: (
                  coluna: string,
                  opcoes: { ascending: boolean }
                ) => Promise<{
                  data: Array<{
                    id: string;
                    empresa_id: string;
                    codigo: string;
                    nome: string;
                  }>;
                  error: unknown;
                }>;
              };
            };
          }) => Promise<unknown>;
        }) => Promise<unknown>;

      };

      const filiais = await executarLeituraPiloto({

        usuarioId: contexto.usuarioId,

        async executar(cliente) {

          const r = await cliente

            .from("filiais")

            .select("id,empresa_id,codigo,nome")

            .order("id", { ascending: true });

          if (r.error || !Array.isArray(r.data)) {
            throw new Error("Catalogo indisponivel.");
          }

          return r.data.filter(
            f => contexto.filiais.includes(f.id)
          );

        }

      });

      return responder({ tipos, filiais });

    }

    const gateway = require(
      "../../../scripts/importacoes/gateway-postgresql-seguranca-piloto.cjs"
    ) as {

      prepararSegurancaPiloto: (
        entrada: EntradaPreparacao
      ) => Promise<Recibo>;

      recuperarPreparacaoSegurancaPiloto: (
        entrada: EntradaConsulta
      ) => Promise<Comprovante>;

      confirmarSegurancaPiloto: (entrada: {
        usuarioId: string;
        filiaisAutorizadas: string[];
        preparacao: Comprovante;
        arquivoNome: string;
        buffer: Buffer;
        declaracaoFechamento: true;
      }) => Promise<Recibo>;

      conciliarSegurancaPiloto: (
        entrada: EntradaConsulta
      ) => Promise<Recibo>;

    };

    if (operacao === "conciliar") {

      const p = parametros(request, ["preparacaoId"]);

      if (!p || !ID.test(p.preparacaoId)) {
        return erro("Identificador inválido.", 422);
      }

      const tamanho = request.headers.get("content-length");

      if (tamanho !== null && tamanho !== "0") {
        return erro("Corpo não permitido.", 422);
      }

      if (request.body) {
        const leitor = request.body.getReader();

        try {
          const { done, value } = await leitor.read();

          if (!done || (value && value.byteLength > 0)) {
            return erro("Corpo não permitido.", 422);
          }
        } finally {
          await leitor.cancel().catch(() => undefined);
          leitor.releaseLock();
        }
      }

      return responder(
        await gateway.conciliarSegurancaPiloto({
          usuarioId: contexto.usuarioId,
          preparacaoId: p.preparacaoId,
        })
      );

    }

    if (operacao === "preparar") {

      const p = parametros(request, [
        "tipo",
        "empresaId",
        "filialId",
        "competencia",
        "arquivo",
      ]);

      if (
        !p ||
        !TIPOS.includes(p.tipo as Tipo) ||
        !UUID.test(p.empresaId) ||
        !UUID.test(p.filialId) ||
        !/^2027-(0[1-9]|1[0-2])-01$/.test(p.competencia) ||
        !nomeArquivoValido(p.arquivo)
      ) return erro("Parâmetros inválidos.", 422);

      if (
        !tipos.includes(p.tipo as Tipo) ||
        !contexto.filiais.includes(p.filialId)
      ) return erro("Escopo não autorizado.", 403);

      const buffer = await lerXlsx(request);

      const r = await gateway.prepararSegurancaPiloto({

        usuarioId: contexto.usuarioId,

        filiaisAutorizadas: contexto.filiais,

        tipo: p.tipo as Tipo,

        empresaId: p.empresaId,

        filialId: p.filialId,

        competencia: p.competencia,

        arquivoNome: p.arquivo,

        buffer,

      });

      // Lista explicita de campos publicos.
      // Nunca devolver assinatura ou comprovante interno.

      return responder({

        preparacaoId: r.preparacaoId,

        expiraEm: r.expiraEm,

        quantidade: r.quantidade,

        totalParticipantes: r.totalParticipantes,

        persistenciaConfirmada: true,

        fonteFechada: false,

        gravacaoExecutada: false,

      });

    }

    const p = parametros(request, [
      "preparacaoId",
      "arquivo",
      "declaracao",
    ]);

    if (
      !p ||
      !ID.test(p.preparacaoId) ||
      !nomeArquivoValido(p.arquivo) ||
      p.declaracao !== "true"
    ) return erro("Confirmação inválida.", 422);

    const buffer = await lerXlsx(request);

    const preparacao =
      await gateway.recuperarPreparacaoSegurancaPiloto({

        usuarioId: contexto.usuarioId,

        preparacaoId: p.preparacaoId,

      });

    if (
      !tipos.includes(preparacao.tipo) ||
      !contexto.filiais.includes(preparacao.filialId) ||
      preparacao.arquivoNome !== p.arquivo
    ) return erro("Preparação divergente.", 403);

    // Revalidar identidade e permissoes apos ler o arquivo.

    const atual = await obterContextoAuthPilotoServidor(
      request.cookies.get(COOKIE_AUTH_PILOTO)?.value
    );

    if (
      !atual ||
      atual.usuarioId !== contexto.usuarioId ||
      atual.administrador ||
      !atual.filiais.includes(preparacao.filialId) ||
      !atual.permissoes.includes("Importações:Visualizar") ||
      !atual.permissoes.includes(`importar:${preparacao.tipo}`)
    ) return erro("Autorização alterada.", 403);

    return responder(
      await gateway.confirmarSegurancaPiloto({

        usuarioId: atual.usuarioId,

        filiaisAutorizadas: atual.filiais,

        preparacao,

        arquivoNome: p.arquivo,

        buffer,

        declaracaoFechamento: true,

      })
    );

  } catch (falha) {

    if (codigoErro(falha) === "42501") {
      return erro("Operação não autorizada.", 403);
    }

    if (codigoErro(falha) === "23505") {
      return erro("Fonte ou preparação já confirmada.", 409);
    }

    if (codigoErro(falha) === "22023") {
      return erro("Preparação expirada ou inválida.", 422);
    }

    if (falha instanceof Error) {

      if (falha.message === "FORMATO") {
        return erro("Formato XLSX obrigatório.", 415);
      }

      if (falha.message === "TAMANHO") {
        return erro("Arquivo vazio ou acima de 10 MB.", 413);
      }

    }

    // Erros inesperados nao autorizam repeticao automatica.

    return responder({

      erro: "Não foi possível concluir a operação.",

      necessitaConciliacao: operacao === "confirmar",

      permiteReenvio: false,

    }, 503);

  }

}
