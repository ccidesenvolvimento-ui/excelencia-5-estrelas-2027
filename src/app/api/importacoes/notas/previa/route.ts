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

function resposta(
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

async function lerArquivo(request: NextRequest) {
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
        throw new Error("Arquivo excede o limite.");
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
    return resposta({
      erro: "Requisicao piloto nao autorizada.",
      gravacaoExecutada: false,
    }, 403);
  }
  if (
    process.env.EXCELENCIA_AUTH_GUARD_ENABLED !== "true" ||
    process.env.EXCELENCIA_IMPORTACOES_NOTAS_PREVIA_ENABLED !== "true"
  ) {
    return resposta({
      erro: "Prévia de notas desabilitada.",
    }, 403);
  }

  const tipo = request.nextUrl.searchParams.get("tipo");

  if (!tipo || !TIPOS.has(tipo)) {
    return resposta({
      erro: "Pilar inválido.",
    }, 422);
  }

  try {
    const usuario =
      await identidadeImportacaoNotas(request);

    if (!usuario) {
      return resposta({
        erro: "Autenticação necessária.",
      }, 401);
    }

    const contexto = await obterContextoCorporativo();

    if (
      !contexto ||
      contexto.usuarioId !== usuario.id ||
      contexto.filiais.length === 0
    ) {
      return resposta({
        erro: "Acesso corporativo não autorizado.",
      }, 403);
    }

    if (
      ambienteAuthPilotoSelecionado() &&
      !contexto.permissoes.includes("Importações:Visualizar")
    ) {
      return resposta({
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
      return resposta({
        erro: "Importação não autorizada.",
      }, 403);
    }

    const contentType = request.headers
      .get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();

    if (contentType !== MIME) {
      return resposta({
        erro: "Formato não permitido.",
      }, 415);
    }

    const tamanho = request.headers.get("content-length");

    if (
      tamanho !== null &&
      (!/^[0-9]+$/.test(tamanho) ||
        Number(tamanho) > LIMITE)
    ) {
      return resposta({
        erro: "Tamanho inválido.",
      }, 413);
    }

    let arquivo: Buffer;

    try {
      arquivo = await lerArquivo(request);
    } catch {
      return resposta({
        erro: "Arquivo vazio ou acima do limite de 10 MB.",
      }, 413);
    }

    if (
      arquivo.length < 4 ||
      arquivo.subarray(0, 4).toString("hex") !== "504b0304"
    ) {
      return resposta({
        erro: "Estrutura XLSX inválida.",
      }, 422);
    }

    const {
      processarNotasXlsx,
    } = require("../../../../../../scripts/importacoes/processar-notas-xlsx.cjs") as {
      processarNotasXlsx: (
        tipo: string,
        buffer: Buffer
      ) => Promise<{
        total: number;
        validos: number;
        invalidos: number;
        erros: Array<{
          linha: number;
          problemas: string[];
        }>;
        gravacaoExecutada: false;
        registros: Array<{
          linha: number;
          competencia: string;
          segmento: string;
          filial: string;
          nome: string;
          matricula: string;
          nota: number;
          fonteDirigibilidade: string | null;
        }>;
      }>;
    };

    type ResultadoNotas = Awaited<
      ReturnType<typeof processarNotasXlsx>
    >;

    let resultado: ResultadoNotas;

    try {
      resultado = await processarNotasXlsx(tipo, arquivo);
    } catch {
      return resposta({
        erro: "Não foi possível validar a planilha.",
      }, 422);
    }

    if (
      !Number.isSafeInteger(resultado.total) ||
      !Number.isSafeInteger(resultado.validos) ||
      !Number.isSafeInteger(resultado.invalidos) ||
      resultado.total !==
        resultado.validos + resultado.invalidos ||
      resultado.gravacaoExecutada !== false ||
      !Array.isArray(resultado.registros) ||
      resultado.registros.length !== resultado.validos
    ) {
      return resposta({
        erro: "Resultado de validação inconsistente.",
      }, 503);
    }

    // As consultas usam a sessão autenticada, sem service_role.
    // A visibilidade permanece restrita às filiais sob RLS.
    const {
      carregarCatalogosCorporativosRh0034,
    } = require("../../../../../../scripts/rh0034/carregar-catalogos-corporativos.cjs") as {
      carregarCatalogosCorporativosRh0034: (
        cliente: unknown,
        filiais: string[]
      ) => Promise<{
        filiais: Array<Record<string, unknown>>;
        colaboradores: Array<Record<string, unknown>>;
        filiaisAutorizadas: string[];
        paginasCompletas: boolean;
        somenteLeitura: boolean;
      }>;
    };

    const {
      conciliarNotas,
    } = require("../../../../../../scripts/importacoes/conciliar-notas.cjs") as {
      conciliarNotas: (
        registros: ResultadoNotas["registros"],
        filiais: Array<Record<string, unknown>>,
        colaboradores: Array<Record<string, unknown>>,
        categorias: Array<Record<string, unknown>>,
        autorizadas: string[],
        opcoes?: { usarHistorico: boolean }
      ) => {
        total: number;
        conciliados: number;
        bloqueados: number;
        registros: Array<{
          linha: number;
          segmento: string;
          colaboradorId: string;
          filialId: string;
          competencia: string;
          nota: number;
          fonteDirigibilidade: string | null;
        }>;
        erros: Array<{
          linha: number;
          problemas: string[];
        }>;
        podeGravar: false;
        gravacaoExecutada: false;
      };
    };

    type ResultadoConciliacao = ReturnType<
      typeof conciliarNotas
    >;

    let conciliacao: ResultadoConciliacao;

    try {
      const catalogos =
        await carregarCatalogosCorporativosRh0034(
          cliente,
          contexto.filiais
        );

      if (
        catalogos.paginasCompletas !== true ||
        catalogos.somenteLeitura !== true
      ) {
        throw new Error("Catálogo incompleto.");
      }

      // Catálogo de oito categorias. Nunca confiar na
      // categoria ou empresa informada pelo arquivo.
      const { data: categorias, error: erroCategorias } =
        await cliente
          .from("categorias")
          .select("id,nome")
          .order("id", { ascending: true });

      if (
        erroCategorias ||
        !Array.isArray(categorias) ||
        categorias.length !== 8
      ) {
        throw new Error("Categorias não disponíveis.");
      }

      conciliacao = conciliarNotas(
        resultado.registros,
        catalogos.filiais,
        catalogos.colaboradores,
        categorias,
        catalogos.filiaisAutorizadas,
        { usarHistorico: true }
      );

      // A categoria vigente na competência prevalece sobre
      // categoria_id atual. Ausência ou ambiguidade bloqueiam.
      if (conciliacao.registros.length > 0) {
        const {
          carregarHistoricoCategorias,
        } = require("../../../../../../scripts/importacoes/carregar-historico-categorias.cjs") as {
          carregarHistoricoCategorias: (
            cliente: unknown,
            ids: string[]
          ) => Promise<{
            registros: Array<Record<string, unknown>>;
            paginasCompletas: boolean;
            somenteLeitura: boolean;
            coberturaGlobalVerificada: false;
            gravacaoExecutada: false;
          }>;
        };

        const {
          validarCategoriasHistoricas,
        } = require("../../../../../../scripts/importacoes/validar-categorias-historicas.cjs") as {
          validarCategoriasHistoricas: (
            registros: typeof conciliacao.registros,
            historicos: Array<Record<string, unknown>>,
            categorias: Array<Record<string, unknown>>
          ) => {
            total: number;
            aprovados: number;
            bloqueados: number;
            erros: Array<{
              linha: number;
              problemas: string[];
            }>;
            somenteLeitura: true;
            podeGravar: false;
            gravacaoExecutada: false;
          };
        };

        const ids = [
          ...new Set(conciliacao.registros.map(
            registro => registro.colaboradorId
          )),
        ];

        const historicos = await carregarHistoricoCategorias(
          cliente,
          ids
        );

        if (
          historicos.paginasCompletas !== true ||
          historicos.somenteLeitura !== true ||
          historicos.coberturaGlobalVerificada !== false ||
          historicos.gravacaoExecutada !== false
        ) {
          throw new Error("Histórico incompleto.");
        }

        const validacao = validarCategoriasHistoricas(
          conciliacao.registros,
          historicos.registros,
          categorias
        );

        if (
          validacao.total !== conciliacao.registros.length ||
          validacao.aprovados + validacao.bloqueados !==
            validacao.total ||
          validacao.somenteLeitura !== true ||
          validacao.podeGravar !== false ||
          validacao.gravacaoExecutada !== false
        ) {
          throw new Error("Validação histórica inconsistente.");
        }

        const linhasBloqueadas = new Set(
          validacao.erros.map(erro => erro.linha)
        );

        const registrosAprovados =
          conciliacao.registros.filter(
            registro => !linhasBloqueadas.has(registro.linha)
          );

        if (
          registrosAprovados.length !== validacao.aprovados
        ) {
          throw new Error("Linhas históricas inconsistentes.");
        }

        conciliacao = {
          ...conciliacao,
          conciliados: registrosAprovados.length,
          bloqueados:
            conciliacao.bloqueados + validacao.bloqueados,
          registros: registrosAprovados,
          erros: [
            ...conciliacao.erros,
            ...validacao.erros,
          ],
        };
      }

      if (
        conciliacao.total !== resultado.validos ||
        conciliacao.conciliados +
          conciliacao.bloqueados !== resultado.validos ||
        conciliacao.podeGravar !== false ||
        conciliacao.gravacaoExecutada !== false
      ) {
        throw new Error("Conciliação inconsistente.");
      }
    } catch {
      return resposta({
        erro: "Não foi possível conciliar os cadastros autorizados.",
      }, 503);
    }

    const {
      carregarNotasExistentes,
    } = require("../../../../../../scripts/importacoes/carregar-notas-existentes.cjs") as {
      carregarNotasExistentes: (
        cliente: unknown,
        tipo: string,
        registros: ResultadoConciliacao["registros"]
      ) => Promise<{
        notas: Array<Record<string, unknown>>;
        ajustes: Array<Record<string, unknown>>;
        coberturaGlobalVerificada: false;
        somenteLeitura: true;
      }>;
    };

    const {
      compararNotasExistentes,
    } = require("../../../../../../scripts/importacoes/comparar-notas-existentes.cjs") as {
      compararNotasExistentes: (
        tipo: string,
        registros: ResultadoConciliacao["registros"],
        notas: Array<Record<string, unknown>>,
        ajustes: Array<Record<string, unknown>>
      ) => {
        total: number;
        novasPotenciais: number;
        inalteradas: number;
        conflitos: number;
        protegidasPorAjuste: number;
        erros: Array<{
          colaboradorId: string | null;
          competencia: string | null;
          problemas: string[];
        }>;
        coberturaGlobalVerificada: false;
        podeGravar: false;
        gravacaoExecutada: false;
      };
    };

    let comparacaoNotas = {
      total: 0,
      novasPotenciais: 0,
      inalteradas: 0,
      conflitos: 0,
      protegidasPorAjuste: 0,
      erros: [] as Array<{
        colaboradorId: string | null;
        competencia: string | null;
        problemas: string[];
      }>,
      coberturaGlobalVerificada: false as const,
      podeGravar: false as const,
      gravacaoExecutada: false as const,
    };

    try {
      if (conciliacao.registros.length > 0) {
        const existentes = await carregarNotasExistentes(
          cliente,
          tipo,
          conciliacao.registros
        );

        if (
          existentes.somenteLeitura !== true ||
          existentes.coberturaGlobalVerificada !== false
        ) {
          throw new Error("Consulta inconsistente.");
        }

        comparacaoNotas = compararNotasExistentes(
          tipo,
          conciliacao.registros,
          existentes.notas,
          existentes.ajustes
        );
      }

      if (
        comparacaoNotas.total !== conciliacao.conciliados ||
        comparacaoNotas.novasPotenciais +
          comparacaoNotas.inalteradas +
          comparacaoNotas.conflitos !== comparacaoNotas.total ||
        comparacaoNotas.podeGravar !== false ||
        comparacaoNotas.gravacaoExecutada !== false
      ) {
        throw new Error("Comparação inconsistente.");
      }
    } catch {
      return resposta({
        erro: "Não foi possível verificar notas e ajustes existentes.",
      }, 503);
    }

    return resposta({
      tipo,
      total: resultado.total,
      validos: resultado.validos,
      invalidos: resultado.invalidos,
      erros: resultado.erros.slice(0, 50),
      errosOmitidos: Math.max(
        0,
        resultado.erros.length - 50
      ),
      conciliacao: {
        total: conciliacao.total,
        conciliados: conciliacao.conciliados,
        bloqueados: conciliacao.bloqueados,
        erros: conciliacao.erros.slice(0, 50),
        errosOmitidos: Math.max(
          0,
          conciliacao.erros.length - 50
        ),
        coberturaGlobalVerificada: false,
        podeGravar: false,
        gravacaoExecutada: false,
      },
      comparacaoNotas: {
        total: comparacaoNotas.total,
        novasPotenciais: comparacaoNotas.novasPotenciais,
        inalteradas: comparacaoNotas.inalteradas,
        conflitos: comparacaoNotas.conflitos,
        protegidasPorAjuste:
          comparacaoNotas.protegidasPorAjuste,
        erros: comparacaoNotas.erros.slice(0, 50).map(e => ({
          competencia: e.competencia,
          problemas: e.problemas,
        })),
        errosOmitidos: Math.max(
          0,
          comparacaoNotas.erros.length - 50
        ),
        coberturaGlobalVerificada: false,
        podeGravar: false,
        gravacaoExecutada: false,
      },
      podeConfirmar: false,
      gravacaoExecutada: false,
      aviso:
        "Prévia restrita às filiais autorizadas. Novas notas são apenas potenciais; RLS não comprova ausência global. Histórico de categorias validado apenas no escopo visível; confirmação transacional ainda pendente.",
    }, 200);

    });
  } catch {
    return resposta({
      erro: "Não foi possível autorizar a prévia.",
    }, 503);
  }
}
