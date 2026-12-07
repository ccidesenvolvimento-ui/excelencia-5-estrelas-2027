import "server-only";

import type {
  ContextoCorporativo,
} from "./autorizacao-servidor";

type SessaoPiloto = {
  usuarioId: string;
  authUsuarioId: string;
  sessaoId: string;
  expiraEm: number;
};

type ResultadoConsulta<T> = {
  data: T;
  error: unknown;
};

type ConsultaPiloto<T> =
  PromiseLike<ResultadoConsulta<T[]>> & {
    select(colunas: string): ConsultaPiloto<T>;
    eq(coluna: string, valor: unknown): ConsultaPiloto<T>;
    maybeSingle(): Promise<ResultadoConsulta<T | null>>;
  };

type ClienteLeituraPiloto = {
  from<T>(tabela: string): ConsultaPiloto<T>;
};

type Perfil = {
  usuario_id: string;
  nome: string;
  administrador: boolean;
  ativo: boolean;
};

type Filial = {
  filial_id: string;
};

type Permissao = {
  permissao: string;
};

const UUID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export const COOKIE_AUTH_PILOTO =
  "__Host-excelencia-piloto-access";

export function ambienteAuthPilotoSelecionado(): boolean {
  return process.env.EXCELENCIA_NOTAS_AMBIENTE === "piloto";
}

function exigirAmbienteAuthPiloto(): void {
  if (
    !ambienteAuthPilotoSelecionado() ||
    process.env.EXCELENCIA_NOTAS_PILOTO_ENABLED !== "true" ||
    process.env.EXCELENCIA_AUTH_GUARD_ENABLED !== "true" ||
    process.env.SUPABASE_URL ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_PROJECT_REF ||
    process.env.DATABASE_URL ||
    process.env.CI ||
    process.env.GITHUB_ACTIONS ||
    process.env.GITHUB_RUN_ID ||
    process.env.EXCELENCIA_NOTAS_TESTE_FICTICIO ||
    process.env.EXCELENCIA_NOTAS_PERSISTENCIA_CI === "true" ||
    process.env.EXCELENCIA_NOTAS_CONFIRMACAO_CI === "true" ||
    process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0"
  ) {
    throw new Error("Ambiente Auth piloto nao autorizado.");
  }
}

export async function verificarSessaoPilotoServidor(
  accessToken: string | undefined
): Promise<SessaoPiloto | null> {

  exigirAmbienteAuthPiloto();

  if (!accessToken) return null;

  const { obterSessaoAuthPiloto } = require(
    "../../../scripts/importacoes/sessao-auth-piloto.cjs"
  ) as {
    obterSessaoAuthPiloto: (
      entrada: {
        accessToken: string;
      }
    ) => Promise<SessaoPiloto | null>;
  };

  const sessao = await obterSessaoAuthPiloto({
    accessToken,
  });

  if (
    !sessao ||
    !UUID.test(sessao.usuarioId) ||
    !UUID.test(sessao.authUsuarioId) ||
    !UUID.test(sessao.sessaoId) ||
    !Number.isSafeInteger(sessao.expiraEm) ||
    sessao.expiraEm <= Date.now()
  ) {
    return null;
  }

  return sessao;
}

export async function obterContextoAuthPilotoServidor(
  accessToken: string | undefined
): Promise<ContextoCorporativo | null> {

  const sessao = await verificarSessaoPilotoServidor(
    accessToken
  );

  if (!sessao) return null;

  const usuarioId = sessao.usuarioId;

  const { executarLeituraPiloto } = require(
    "../../../scripts/importacoes/transacao-leitura-piloto.cjs"
  ) as {
    executarLeituraPiloto: (
      entrada: {
        usuarioId: string;
        executar: (
          cliente: ClienteLeituraPiloto
        ) => Promise<ContextoCorporativo | null>;
      }
    ) => Promise<ContextoCorporativo | null>;
  };

  return executarLeituraPiloto({
    usuarioId,

    async executar(cliente) {

      const perfil = await cliente
        .from<Perfil>("perfis")
        .select("usuario_id,nome,administrador,ativo")
        .eq("usuario_id", usuarioId)
        .maybeSingle();

      if (
        perfil.error ||
        !perfil.data ||
        perfil.data.usuario_id !== usuarioId ||
        perfil.data.ativo !== true ||
        typeof perfil.data.nome !== "string" ||
        typeof perfil.data.administrador !== "boolean"
      ) {
        return null;
      }

      const filiais = await cliente
        .from<Filial>("filiais_usuario")
        .select("filial_id")
        .eq("usuario_id", usuarioId);

      if (
        filiais.error ||
        !Array.isArray(filiais.data) ||
        filiais.data.length === 0 ||
        filiais.data.some(
          f => typeof f.filial_id !== "string" ||
               !UUID.test(f.filial_id)
        )
      ) {
        return null;
      }

      const permissoes = await cliente
        .from<Permissao>("permissoes_usuario")
        .select("permissao")
        .eq("usuario_id", usuarioId);

      if (
        permissoes.error ||
        !Array.isArray(permissoes.data) ||
        permissoes.data.some(
          p => typeof p.permissao !== "string" ||
               p.permissao.length === 0
        )
      ) {
        return null;
      }

      if (sessao.expiraEm <= Date.now()) return null;

      return {
        usuarioId,
        nome: perfil.data.nome,
        administrador: perfil.data.administrador,
        filiais: [...new Set(
          filiais.data.map(f => f.filial_id)
        )],
        permissoes: [...new Set(
          permissoes.data.map(p => p.permissao)
        )],
      };
    },
  });
}
