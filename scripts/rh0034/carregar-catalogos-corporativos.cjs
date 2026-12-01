"use strict";

const {
  carregarCatalogoPaginado,
} = require("./carregar-catalogo-paginado.cjs");

/**
 * Recebe um cliente Supabase autenticado, com RLS ativo.
 * A autorizacao administrativa e validada pela API chamadora.
 * Somente SELECT. Nenhuma escrita.
 */
async function carregarCatalogosCorporativosRh0034(
  supabase,
  filiaisAutorizadas
) {
  if (
    !supabase ||
    typeof supabase.from !== "function" ||
    !Array.isArray(filiaisAutorizadas) ||
    filiaisAutorizadas.length === 0 ||
    filiaisAutorizadas.length > 1000 ||
    filiaisAutorizadas.some(
      id => typeof id !== "string" || !id.trim()
    )
  ) {
    throw new Error("Contexto de consulta invalido.");
  }

  const autorizadas = new Set(filiaisAutorizadas);

  if (autorizadas.size !== filiaisAutorizadas.length) {
    throw new Error("Filiais autorizadas duplicadas.");
  }

  async function consultar(tabela, campos, coluna, valores) {
    if (!valores.length) {
      throw new Error("Consulta sem escopo definido.");
    }

    return carregarCatalogoPaginado(
      (inicio, fim) =>
        supabase
          .from(tabela)
          .select(campos, { count: "exact" })
          .in(coluna, valores)
          .order("id", { ascending: true })
          .range(inicio, fim),
      {
        tamanhoPagina: 500,
        limiteRegistros: 20000,
      }
    );
  }

  const filiais = await consultar(
    "filiais",
    "id,empresa_id,codigo,nome,ativa",
    "id",
    [...autorizadas]
  );

  // Falhar se qualquer filial autorizada nao estiver visivel.
  const idsFiliais = new Set(
    filiais.registros.map(f => f.id)
  );

  if (
    idsFiliais.size !== autorizadas.size ||
    [...autorizadas].some(id => !idsFiliais.has(id))
  ) {
    throw new Error(
      "Catalogo de filiais incompleto ou nao autorizado."
    );
  }

  for (const filial of filiais.registros) {
    if (
      !autorizadas.has(filial.id) ||
      !filial.empresa_id ||
      typeof filial.codigo !== "string" ||
      !filial.codigo.trim() ||
      filial.ativa !== true
    ) {
      throw new Error("Filial invalida ou inativa.");
    }
  }

  const idsEmpresas = [
    ...new Set(filiais.registros.map(f => f.empresa_id)),
  ];

  const empresas = await consultar(
    "empresas",
    "id,codigo,nome",
    "id",
    idsEmpresas
  );

  const empresasVisiveis = new Set(
    empresas.registros.map(e => e.id)
  );

  if (
    empresasVisiveis.size !== idsEmpresas.length ||
    idsEmpresas.some(id => !empresasVisiveis.has(id))
  ) {
    throw new Error("Catalogo de empresas incompleto.");
  }

  const colaboradores = await consultar(
    "colaboradores",
    [
      "id",
      "empresa_id",
      "filial_id",
      "matricula",
      "nome",
      "funcao",
      "secao",
      "situacao_rh",
      "categoria_id",
      "participa_programa",
      "categorizacao_status",
    ].join(","),
    "filial_id",
    [...autorizadas]
  );

  const filialPorId = new Map(
    filiais.registros.map(f => [f.id, f])
  );

  for (const pessoa of colaboradores.registros) {
    const filial = filialPorId.get(pessoa.filial_id);

    if (
      !filial ||
      filial.empresa_id !== pessoa.empresa_id
    ) {
      throw new Error(
        "Colaborador fora do escopo ou empresa inconsistente."
      );
    }
  }

  return {
    empresas: empresas.registros,
    filiais: filiais.registros,
    colaboradores: colaboradores.registros,
    filiaisAutorizadas: [...autorizadas],
    paginasCompletas:
      empresas.paginasCompletas &&
      filiais.paginasCompletas &&
      colaboradores.paginasCompletas,
    coberturaGlobalVerificada: false,
    somenteLeitura: true,
  };
}

module.exports = {
  carregarCatalogosCorporativosRh0034,
};
