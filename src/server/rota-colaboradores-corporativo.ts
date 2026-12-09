import { NextResponse, type NextRequest } from "next/server";

import {
  obterContextoCorporativo,
  possuiPermissaoCorporativa,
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
} from "@/lib/supabase/http-auth-piloto-servidor";

export const dynamic = "force-dynamic";

function responder(dados: Record<string, unknown>, status: number) {
  return NextResponse.json(dados, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}


type ColaboradorPiloto = {
  id: string;
  nome: string;
  matricula: string;
  filial_id: string;
  funcao: string | null;
  situacao_rh: string | null;
  categoria_id: number | string | null;
  categorizacao_status: string;
  participa_programa: boolean;
};

type ResultadoConsultaPiloto = {
  data: ColaboradorPiloto[];
  count: number;
  error: null;
};

type FilialPiloto = {
  id: string;
  nome: string;
  ativa: boolean;
};

type ResultadoConsultaEnriquecida =
  ResultadoConsultaPiloto & {
    filiais: FilialPiloto[];
  };

type ClienteLeituraPiloto = {
  from(tabela: "filiais"): {
    select(campos: string): {
      in(
        coluna: "id",
        valores: string[]
      ): Promise<{
        data: FilialPiloto[];
        error: null;
      }>;
    };
  };
  from(tabela: "colaboradores"): {
    select: (
      campos: string,
      opcoes: { count: "exact" }
    ) => {
      in: (
        coluna: "filial_id",
        valores: string[]
      ) => {
        order: (coluna: "id") => {
          range: (
            inicio: number,
            fim: number
          ) => Promise<ResultadoConsultaPiloto>;
        };
      };
    };
  };
};

async function consultarColaboradoresPiloto(
  request: NextRequest,
  pagina: number,
  tamanho: number
) {
  if (
    !ambienteHttpAuthPilotoValido() ||
    process.env.EXCELENCIA_RH0034_HTTP_PILOTO_ENABLED !== "true"
  ) {
    return responder({
      erro: "Consulta RH0034 desabilitada.",
    }, 403);
  }

  // Consulta somente leitura: recusar origem explicitamente externa.
  const origem = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");

  if (
    (origem !== null &&
      origem !== process.env.EXCELENCIA_PILOTO_APP_ORIGIN) ||
    (site !== null && site !== "same-origin" && site !== "none")
  ) {
    return responder({
      erro: "Origem não autorizada.",
    }, 403);
  }

  if (pagina > 200) {
    return responder({
      erro: "Página fora do limite operacional.",
    }, 422);
  }

  const contexto = await obterContextoAuthPilotoServidor(
    request.cookies.get(COOKIE_AUTH_PILOTO)?.value
  );

  if (!contexto) {
    return responder({
      erro: "Autenticação necessária.",
    }, 401);
  }

  if (
    contexto.administrador !== true ||
    !contexto.permissoes.includes("RH0034:Visualizar") ||
    contexto.filiais.length === 0
  ) {
    return responder({
      erro: "Acesso não autorizado.",
    }, 403);
  }

  const { executarLeituraPiloto } = require(
    "../../scripts/importacoes/transacao-leitura-piloto.cjs"
  ) as {
    executarLeituraPiloto: (entrada: {
      usuarioId: string;
      executar: (
        cliente: ClienteLeituraPiloto
      ) => Promise<ResultadoConsultaEnriquecida>;
    }) => Promise<ResultadoConsultaEnriquecida>;
  };

  const inicio = (pagina - 1) * tamanho;
  const fim = inicio + tamanho - 1;

  const resultado = await executarLeituraPiloto({
    usuarioId: contexto.usuarioId,
    executar: async cliente => {

      const colaboradores = await cliente
        .from("colaboradores")
        .select(
          "id,nome,matricula,filial_id,funcao,situacao_rh,categoria_id,categorizacao_status,participa_programa",
          { count: "exact" }
        )
        .in("filial_id", contexto.filiais)
        .order("id")
        .range(inicio, fim);

      if (
        colaboradores.error !== null ||
        !Array.isArray(colaboradores.data)
      ) {
        throw new Error("Consulta cadastral inconsistente.");
      }

      const idsAutorizados = new Set(contexto.filiais);

      const ids = [...new Set(
        colaboradores.data.map(item => item.filial_id)
      )];

      if (
        ids.some(id =>
          typeof id !== "string" ||
          !idsAutorizados.has(id)
        )
      ) {
        throw new Error("Filial fora do escopo.");
      }

      if (ids.length === 0) {
        return {
          ...colaboradores,
          filiais: []
        };
      }

      const catalogo = await cliente
        .from("filiais")
        .select("id,nome,ativa")
        .in("id", ids);

      if (
        catalogo.error !== null ||
        !Array.isArray(catalogo.data)
      ) {
        throw new Error("Catalogo de filiais indisponivel.");
      }

      return {
        ...colaboradores,
        filiais: catalogo.data
      };
    },
  });

  const filiais = new Set(contexto.filiais);

  if (
    resultado.error !== null ||
    !Array.isArray(resultado.data) ||
    !Number.isSafeInteger(resultado.count) ||
    resultado.count < 0 ||
    resultado.count > 20000 ||
    resultado.data.length > tamanho ||
    resultado.data.length !== Math.min(
      tamanho,
      Math.max(0, resultado.count - inicio)
    ) ||
    !resultado.data.every(item =>
      item &&
      typeof item.id === "string" &&
      typeof item.nome === "string" &&
      typeof item.matricula === "string" &&
      typeof item.filial_id === "string" &&
      filiais.has(item.filial_id)
    )
  ) {
    return responder({
      erro: "Inconsistência na consulta autorizada.",
    }, 503);
  }

  const idsConsultados = new Set(
    resultado.data.map(item => item.filial_id)
  );

  const nomesFiliais = new Map<string, string>();

  if (
    !Array.isArray(resultado.filiais) ||
    resultado.filiais.length !== idsConsultados.size
  ) {
    return responder({
      erro: "Catálogo de filiais inconsistente.",
    }, 503);
  }

  for (const filial of resultado.filiais) {

    if (
      !filial ||
      typeof filial.id !== "string" ||
      !idsConsultados.has(filial.id) ||
      !filiais.has(filial.id) ||
      nomesFiliais.has(filial.id) ||
      filial.ativa !== true ||
      typeof filial.nome !== "string" ||
      !filial.nome.trim()
    ) {
      return responder({
        erro: "Catálogo de filiais não autorizado.",
      }, 503);
    }

    nomesFiliais.set(
      filial.id,
      filial.nome.trim()
    );
  }

  return responder({
    colaboradores: resultado.data.map(item => ({
      ...item,
      filial_nome: nomesFiliais.get(item.filial_id)
    })),
    pagina,
    tamanho,
    total: resultado.count,
    totalPaginas: Math.ceil(resultado.count / tamanho),
  }, 200);
}

export async function GET(request: NextRequest) {
  const paginaRaw = request.nextUrl.searchParams.get("pagina") ?? "1";

  if (!/^[1-9][0-9]{0,5}$/.test(paginaRaw)) {
    return responder({ erro: "Página inválida." }, 422);
  }

  const pagina = Number(paginaRaw);
  const tamanho = 100;
  const inicio = (pagina - 1) * tamanho;
  const fim = inicio + tamanho - 1;
  if (process.env.EXCELENCIA_AUTH_GUARD_ENABLED !== "true") {
    return responder({ erro: "Consulta corporativa desabilitada." }, 403);
  }

  try {
    if (ambienteAuthPilotoSelecionado()) {
      return await consultarColaboradoresPiloto(
        request, pagina, tamanho
      );
    }

    const usuario = await verificarUsuarioSupabase();

    if (!usuario) {
      return responder({ erro: "Autenticação necessária." }, 401);
    }

    const contexto = await obterContextoCorporativo();

    if (!possuiPermissaoCorporativa(
      contexto,
      "RH0034:Visualizar"
    )) {
      return responder({ erro: "Acesso não autorizado." }, 403);
    }

    if (!contexto || contexto.usuarioId !== usuario.id) {
      return responder({ erro: "Contexto inválido." }, 403);
    }

    const supabase = await criarClienteAutenticadoServidor();

    const { data, error, count } = await supabase
      .from("colaboradores")
      .select(
        "id,nome,matricula,filial_id,funcao,situacao_rh,categoria_id",
        { count: "exact" }
      )
      .in("filial_id", contexto.filiais)
      .order("nome")
      .order("id")
      .range(inicio, fim);

    if (error) {
      return responder(
        { erro: "Falha na consulta corporativa." },
        503
      );
    }

    const filiaisPermitidas = new Set(contexto.filiais);

    const colaboradores = (data ?? []).filter(
      colaborador =>
        colaborador.filial_id !== null &&
        filiaisPermitidas.has(colaborador.filial_id)
    );

    if (colaboradores.length !== (data ?? []).length) {
      return responder(
        { erro: "Inconsistência no escopo de acesso." },
        503
      );
    }

    return responder({
      colaboradores,
      pagina,
      tamanho,
      total: count,
      totalPaginas: count === null ? null : Math.ceil(count / tamanho),
    }, 200);
  } catch {
    return responder(
      { erro: "Não foi possível validar a consulta." },
      503
    );
  }
}
