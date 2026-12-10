"use strict";

const TABELAS = Object.freeze({
  perfis: "usuario_id,nome,administrador,ativo",
  permissoes_usuario: "usuario_id,permissao",
  filiais_usuario: "usuario_id,filial_id",
  empresas: "id,codigo,nome",
  filiais: "id,empresa_id,codigo,nome,ativa",
  colaboradores: [
    "id", "empresa_id", "filial_id", "matricula",
    "nome", "funcao", "secao", "situacao_rh",
    "categoria_id", "participa_programa",
    "categorizacao_status",
    "desligado_manual", "desligado_em",
  ].join(","),
  categorias: "id,nome",
  historico_categorias: [
    "id", "colaborador_id", "categoria_id",
    "origem", "competencia_inicio", "competencia_fim",
  ].join(","),
  notas_mensais: [
    "id", "colaborador_id", "competencia",
    "estrela", "nota", "fonte_dirigibilidade",
  ].join(","),
  ajustes_notas: "id,nota_mensal_id",

  notas_mensais_efetivas: [
    "id", "colaborador_id", "competencia",
    "estrela", "nota", "nota_efetiva",
    "possui_ajuste",
  ].join(","),

  ferias: [
    "id", "colaborador_id",
    "inicio", "termino", "dias_gozo",
  ].join(","),

  penalizacoes_seguranca: [
    "id", "colaborador_id", "competencia",
    "tipo", "descricao", "importacao_id",
  ].join(","),
});

const TIPOS = new Set([
  "produtividade", "dirigibilidade",
  "jornada", "treinamentos", "rh0034",
  "advertencias", "acidentes",
]);

function criarClienteLeituraPiloto(cliente) {
  if (!cliente || typeof cliente.query !== "function") {
    throw new Error("Conexao de leitura invalida.");
  }

  function from(tabela) {
    if (!Object.hasOwn(TABELAS, tabela)) {
      throw new Error("Tabela nao autorizada.");
    }

    const permitidas = new Set(TABELAS[tabela].split(","));
    let campos, ordem, contar = false, usado = false;
    const filtros = [], parametros = [];

    function validarColuna(coluna) {
      if (!permitidas.has(coluna)) {
        throw new Error("Coluna nao autorizada.");
      }
      return `"${coluna}"`;
    }

    async function executar(inicio = 0, limite = 1001) {
      if (usado || !campos) {
        throw new Error("Consulta invalida ou reutilizada.");
      }
      usado = true;

      const where = filtros.length
        ? " WHERE " + filtros.join(" AND ") : "";

      const base = ` FROM public."${tabela}"${where}`;
      const ordenar = ordem ? ` ORDER BY ${ordem}` : "";

      let count = null;

      if (contar) {
        const r = await cliente.query(
          "SELECT count(*)::int AS total" + base, parametros
        );
        count = r.rows[0].total;
        if (!Number.isSafeInteger(count) || count < 0 ||
            count > 20000) {
          throw new Error("Contagem fora do limite.");
        }
      }

      const n = parametros.length;

      const r = await cliente.query(
        "SELECT " + campos + base + ordenar +
        ` LIMIT $${n + 1} OFFSET $${n + 2}`,
        [...parametros, limite, inicio]
      );

      return { data: r.rows, count, error: null };
    }

    const consulta = {
      select(colunas, opcoes = {}) {
        if (campos || typeof colunas !== "string") {
          throw new Error("Selecao invalida.");
        }
        campos = colunas.split(",").map(c => {
          const nome = c.trim();
          const coluna = validarColuna(nome);

          const dataHistorica =
            tabela === "historico_categorias" &&
            ["competencia_inicio", "competencia_fim"].includes(nome);

          const dataNota =
            [
              "notas_mensais",
              "notas_mensais_efetivas",
              "penalizacoes_seguranca",
            ].includes(tabela) &&
            nome === "competencia";

          const dataFerias =
            tabela === "ferias" &&
            ["inicio", "termino"].includes(nome);

          const dataDesligamento =
            tabela === "colaboradores" &&
            nome === "desligado_em";

          if (
            dataHistorica ||
            dataNota ||
            dataFerias ||
            dataDesligamento
          ) {
            return `pg_catalog.to_char(${coluna}, 'YYYY-MM-DD') AS ${coluna}`;
          }

          return coluna;
        }).join(",");
        contar = opcoes.count === "exact";
        return consulta;
      },
      eq(coluna, valor) {
        const c = validarColuna(coluna);
        parametros.push(valor);
        filtros.push(`${c} = $${parametros.length}`);
        return consulta;
      },
      in(coluna, valores) {
        const c = validarColuna(coluna);
        if (!Array.isArray(valores) || !valores.length ||
            valores.length > 1000) {
          throw new Error("Filtro invalido.");
        }
        parametros.push([...valores]);
        filtros.push(`${c} = ANY($${parametros.length})`);
        return consulta;
      },
      order(coluna, opcoes = {}) {
        if (coluna !== "id" || ordem) {
          throw new Error("Ordenacao invalida.");
        }
        ordem = validarColuna(coluna) +
          (opcoes.ascending === false ? " DESC" : " ASC");
        return consulta;
      },
      range(inicio, fim) {
        if (!contar || !ordem ||
            !Number.isSafeInteger(inicio) ||
            !Number.isSafeInteger(fim) ||
            inicio < 0 || fim < inicio ||
            fim >= 20000 || fim - inicio >= 500) {
          throw new Error("Paginacao invalida.");
        }
        return executar(inicio, fim - inicio + 1);
      },
      async maybeSingle() {
        const r = await executar(0, 2);
        if (r.data.length > 1) {
          throw new Error("Resultado ambiguo.");
        }
        return { data: r.data[0] ?? null, error: null };
      },
      then(resolve, reject) {
        return executar().then(r => {
          if (r.data.length > 1000) {
            throw new Error("Consulta exige paginacao.");
          }
          return r;
        }).then(resolve, reject);
      },
    };

    return Object.freeze(consulta);
  }

  async function rpc(nome, argumentos) {
    if (nome !== "pode_importar_tipo" ||
        !TIPOS.has(argumentos?.p_tipo)) {
      throw new Error("RPC nao autorizada.");
    }

    const r = await cliente.query(
      "SELECT public.pode_importar_tipo($1::text) AS autorizado",
      [argumentos.p_tipo]
    );

    if (r.rows.length !== 1 ||
        typeof r.rows[0].autorizado !== "boolean") {
      throw new Error("Autorizacao inconsistente.");
    }

    return { data: r.rows[0].autorizado, error: null };
  }

  return Object.freeze({ from, rpc });
}

module.exports = { criarClienteLeituraPiloto };
