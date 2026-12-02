/**
 * Somente para o checkout descartavel do GitHub Actions.
 * Nunca substituir a sessao de uma aplicacao publicada.
 */
import "server-only";
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";

type Linha = Record<string, unknown>;
type Papel = "responsavel" | "sem-permissao" | "anonimo";

const usuario = "71000000-0000-4000-8000-000000000001";
const empresa = "71000000-0000-4000-8000-000000000010";
const filial = "71000000-0000-4000-8000-000000000011";

const idPessoa = (n: number) =>
  `71000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const pessoas: Linha[] = [1, 2, 3].map(n => ({
  id: idPessoa(n + 20),
  empresa_id: empresa,
  filial_id: filial,
  matricula: `00${n}`,
  nome: `PESSOA FICTICIA ${n}`,
  funcao: "Motorista",
  secao: "OPERACAO FICTICIA",
  situacao_rh: "ATIVO",
  // A primeira pessoa mudou de categoria.
  // Janeiro ainda pertence à categoria Florestal.
  categoria_id: n === 1 ? 2 : 1,
  participa_programa: true,
  categorizacao_status: "manual",
}));

const categorias = [
  "Florestal",
  "Sucro",
  "Mineração",
  "Bebidas",
  "Rodoviário – Cavalo Mecânico",
  "Motoristas de Truck/Toco",
  "E-commerce",
  "Operadores de Máquinas e Tratores",
].map((nome, index) => ({ id: index + 1, nome }));

const tabelas: Record<string, Linha[]> = {
  perfis: [{
    usuario_id: usuario,
    nome: "RESPONSAVEL FICTICIO",
    administrador: false,
    ativo: true,
  }],
  filiais_usuario: [{
    usuario_id: usuario,
    filial_id: filial,
  }],
  permissoes_usuario: [{
    usuario_id: usuario,
    permissao: "importar:produtividade",
  }],
  empresas: [{
    id: empresa,
    codigo: "01",
    nome: "EMPRESA FICTICIA",
  }],
  filiais: [{
    id: filial,
    empresa_id: empresa,
    codigo: "001",
    nome: "FILIAL FICTICIA",
    ativa: true,
  }],
  colaboradores: pessoas,
  categorias,
  historico_categorias: pessoas.map((pessoa, i) => ({
    id: idPessoa(i + 201),
    colaborador_id: pessoa.id,
    categoria_id: 1,
    origem: "manual",
    competencia_inicio: "2027-01-01",
    competencia_fim: null,
  })),
  notas_mensais: [
    {
      id: idPessoa(101),
      colaborador_id: pessoas[0].id,
      competencia: "2027-01-01",
      estrela: "produtividade",
      nota: "85.00",
      fonte_dirigibilidade: null,
    },
    {
      id: idPessoa(102),
      colaborador_id: pessoas[1].id,
      competencia: "2027-01-01",
      estrela: "produtividade",
      nota: "90.00",
      fonte_dirigibilidade: null,
    },
  ],
  ajustes_notas: [{
    id: 1,
    nota_mensal_id: idPessoa(101),
  }],
};

function consultar(tabela: string, papel: Papel) {
  if (!Object.hasOwn(tabelas, tabela)) {
    throw new Error("Tabela ficticia nao permitida.");
  }

  const filtros: Array<[string, unknown]> = [];
  let colunaOrdenacao = "";
  let contar = false;

  function linhasFiltradas(): Linha[] {
    let linhas = [...tabelas[tabela]];

    if (
      tabela === "permissoes_usuario" &&
      papel !== "responsavel"
    ) {
      linhas = [];
    }

    for (const [coluna, valor] of filtros) {
      linhas = linhas.filter(linha =>
        Array.isArray(valor)
          ? valor.includes(linha[coluna])
          : linha[coluna] === valor
      );
    }

    if (colunaOrdenacao) {
      linhas.sort((a, b) => {
        if (tabela === "ajustes_notas") {
          const x = BigInt(a.id as number);
          const y = BigInt(b.id as number);
          return x < y ? -1 : x > y ? 1 : 0;
        }
        return String(a[colunaOrdenacao]).localeCompare(
          String(b[colunaOrdenacao])
        );
      });
    }

    return linhas;
  }

  const consulta = {
    select(_colunas: string, opcoes?: { count?: string }) {
      contar = opcoes?.count === "exact";
      return consulta;
    },
    eq(coluna: string, valor: unknown) {
      filtros.push([coluna, valor]);
      return consulta;
    },
    in(coluna: string, valores: unknown[]) {
      filtros.push([coluna, valores]);
      return consulta;
    },
    order(coluna: string) {
      if (coluna !== "id") {
        throw new Error("Ordenacao nao permitida.");
      }
      colunaOrdenacao = coluna;
      return consulta;
    },
    async maybeSingle() {
      const linhas = linhasFiltradas();
      return {
        data: linhas.length === 1 ? linhas[0] : null,
        error: null,
      };
    },
    async range(inicio: number, fim: number) {
      if (!contar || colunaOrdenacao !== "id") {
        throw new Error("Paginacao invalida.");
      }
      const linhas = linhasFiltradas();
      return {
        data: linhas.slice(inicio, fim + 1),
        count: linhas.length,
        error: null,
      };
    },
    then(
      resolver: (valor: {
        data: Linha[];
        error: null;
      }) => unknown,
      rejeitar?: (erro: unknown) => unknown
    ) {
      return Promise.resolve({
        data: linhasFiltradas(),
        error: null as null,
      }).then(resolver, rejeitar);
    },
  };

  return consulta;
}

async function papelAtual(): Promise<Papel> {
  const loja = await cookies();
  const valor = loja.get("e5_teste_notas")?.value;

  return valor === "responsavel" || valor === "sem-permissao"
    ? valor
    : "anonimo";
}

export async function criarClienteAutenticadoServidor():
  Promise<SupabaseClient> {
  if (
    process.env.CI !== "true" ||
    process.env.EXCELENCIA_NOTAS_TESTE_FICTICIO !== "1"
  ) {
    throw new Error("Fixture proibida fora do CI.");
  }

  const papel = await papelAtual();

  const cliente = {
    auth: {
      async getUser() {
        return {
          data: {
            user: papel === "anonimo"
              ? null
              : { id: usuario },
          },
          error: null,
        };
      },
    },
    async rpc(nome: string, argumentos?: Record<string, unknown>) {
      if (
        nome !== "pode_importar_tipo" ||
        argumentos?.p_tipo !== "produtividade"
      ) {
        throw new Error("RPC ficticia inesperada.");
      }
      return {
        data: papel === "responsavel",
        error: null,
      };
    },
    from(tabela: string) {
      return consultar(tabela, papel);
    },
  };

  return cliente as unknown as SupabaseClient;
}

export async function verificarUsuarioSupabase() {
  const cliente = await criarClienteAutenticadoServidor();
  const { data, error } = await cliente.auth.getUser();
  return error ? null : data.user;
}
