// SOMENTE CI RH0034. Nunca usar na aplicacao publicada.
import "server-only";
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";

type Papel =
  | "admin"
  | "admin-sem-permissao"
  | "comum"
  | "anonimo";

type Linha = Record<string, unknown>;

const usuarioId = "71000000-0000-4000-8000-000000000001";
const empresaId = "71000000-0000-4000-8000-000000000010";
const filialId = "71000000-0000-4000-8000-000000000011";

const tabelas: Record<string, Linha[]> = {
  perfis: [
    {
      usuario_id: usuarioId,
      nome: "USUARIO FICTICIO",
      administrador: true,
      ativo: true,
    },
  ],
  filiais_usuario: [
    { usuario_id: usuarioId, filial_id: filialId },
  ],
  permissoes_usuario: [
    { usuario_id: usuarioId, permissao: "RH0034:Importar" },
  ],
  filiais: [
    {
      id: filialId,
      empresa_id: empresaId,
      codigo: "001",
      nome: "FILIAL FICTICIA",
      ativa: true,
    },
  ],
  empresas: [
    {
      id: empresaId,
      codigo: "01",
      nome: "EMPRESA FICTICIA",
    },
  ],
  colaboradores: [
    {
      id: "71000000-0000-4000-8000-000000000021",
      empresa_id: empresaId,
      filial_id: filialId,
      matricula: "001",
      nome: "PESSOA FICTICIA",
      funcao: "Motorista de Truck",
      secao: "OPERACAO TESTE",
      situacao_rh: "ATIVO",
      categoria_id: 6,
      participa_programa: true,
      categorizacao_status: "manual",
    },
    {
      id: "71000000-0000-4000-8000-000000000022",
      empresa_id: empresaId,
      filial_id: filialId,
      matricula: "002",
      nome: "PESSOA FICTICIA",
      funcao: "Motorista de Truck",
      secao: "OPERACAO TESTE",
      situacao_rh: "ATIVO",
      categoria_id: 8,
      participa_programa: true,
      categorizacao_status: "manual",
    },
  ],
};

function resultado(data: unknown) {
  return { data, error: null };
}

function consulta(tabela: string, papel: Papel) {
  if (!Object.hasOwn(tabelas, tabela)) {
    throw new Error("Tabela ficticia nao prevista.");
  }

  const filtros: Array<[string, unknown]> = [];
  let ordenarPor = "";
  let contar = false;

  function obterLinhas() {
    let linhas = [...tabelas[tabela]];

    if (tabela === "perfis") {
      linhas = linhas.map(linha => ({
        ...linha,
        administrador: papel !== "comum",
      }));
    }

    if (
      tabela === "permissoes_usuario" &&
      papel !== "admin"
    ) {
      linhas = [];
    }

    for (const [campo, valor] of filtros) {
      if (Array.isArray(valor)) {
        linhas = linhas.filter(linha =>
          valor.includes(linha[campo])
        );
      } else {
        linhas = linhas.filter(linha =>
          linha[campo] === valor
        );
      }
    }

    if (ordenarPor) {
      linhas.sort((a, b) =>
        String(a[ordenarPor]).localeCompare(
          String(b[ordenarPor])
        )
      );
    }

    return linhas;
  }

  const query = {
    select(
      _campos: string,
      opcoes?: { count?: string }
    ) {
      contar = opcoes?.count === "exact";
      return query;
    },
    eq(campo: string, valor: unknown) {
      filtros.push([campo, valor]);
      return query;
    },
    in(campo: string, valores: unknown[]) {
      filtros.push([campo, valores]);
      return query;
    },
    order(campo: string) {
      if (campo !== "id") {
        throw new Error("Ordenacao nao prevista.");
      }
      ordenarPor = campo;
      return query;
    },
    limit(_quantidade: number) {
      return query;
    },
    async maybeSingle() {
      const linhas = obterLinhas();
      return resultado(linhas.length === 1 ? linhas[0] : null);
    },
    async range(inicio: number, fim: number) {
      if (!contar || ordenarPor !== "id") {
        throw new Error("Paginacao sem contrato esperado.");
      }
      const linhas = obterLinhas();
      return {
        data: linhas.slice(inicio, fim + 1),
        count: linhas.length,
        error: null,
      };
    },
    then(
      resolver: (valor: ReturnType<typeof resultado>) => unknown,
      rejeitar?: (erro: unknown) => unknown
    ) {
      return Promise.resolve(resultado(obterLinhas()))
        .then(resolver, rejeitar);
    },
  };

  return query;
}

export async function criarClienteAutenticadoServidor():
  Promise<SupabaseClient> {
  if (
    process.env.CI !== "true" ||
    process.env.EXCELENCIA_RH0034_TESTE_FICTICIO !== "1"
  ) {
    throw new Error("Fixture RH0034 fora do ambiente CI.");
  }

  const loja = await cookies();
  const valor = loja.get("e5_teste_rh0034")?.value;

  const papel: Papel =
    valor === "admin" ||
    valor === "admin-sem-permissao" ||
    valor === "comum"
      ? valor
      : "anonimo";

  const cliente = {
    auth: {
      async getUser() {
        return resultado({
          user: papel === "anonimo"
            ? null
            : { id: usuarioId },
        });
      },
    },
    async rpc(nome: string, args?: Record<string, unknown>) {
      if (nome === "pode_importar_tipo") {
        if (args?.p_tipo !== "rh0034") {
          throw new Error("Tipo RPC invalido.");
        }
        return resultado(papel === "admin");
      }

      if (nome === "confirmar_importacao_rh0034") {
        if (papel !== "admin") {
          return { data: null, error: { message: "Negado" } };
        }

        const registros = args?.p_registros;

        if (
          !Array.isArray(registros) ||
          registros.length !== 2 ||
          registros.some(r =>
            !r ||
            typeof r !== "object" ||
            typeof r.chapa !== "string"
          ) ||
          registros[0].chapa !== "001" ||
          registros[1].chapa !== "003" ||
          typeof args?.p_sha256 !== "string" ||
          !/^[a-f0-9]{64}$/.test(args.p_sha256) ||
          args?.p_arquivo_nome !== "RH0034.xlsx"
        ) {
          throw new Error("Contrato da confirmacao invalido.");
        }

        // Simulacao SEM escrita: uma inclusao e um existente.
        return resultado({
          importacaoId: "71000000-0000-4000-8000-000000000099",
          inseridos: 1,
          atualizados: 0,
          inalterados: 1,
          gravacaoExecutada: true,
        });
      }

      throw new Error("RPC nao prevista na fixture.");
    },
    from(tabela: string) {
      return consulta(tabela, papel);
    },
  };

  return cliente as unknown as SupabaseClient;
}

export async function verificarUsuarioSupabase() {
  const cliente = await criarClienteAutenticadoServidor();
  const { data, error } = await cliente.auth.getUser();
  return error ? null : data.user;
}
