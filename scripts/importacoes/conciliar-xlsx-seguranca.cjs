"use strict";

const {
  carregarCatalogosCorporativosRh0034,
} = require(
  "../rh0034/carregar-catalogos-corporativos.cjs"
);

const {
  carregarHistoricoCategorias,
} = require(
  "./carregar-historico-categorias.cjs"
);

const {
  processarXlsxSeguranca,
} = require(
  "./processar-xlsx-seguranca.cjs"
);

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const COMPETENCIA =
  /^2027-(0[1-9]|1[0-2])-01$/;

function normalizarNome(valor) {

  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();

}

async function conciliarXlsxSeguranca({
  cliente,
  filiaisAutorizadas,
  empresaId,
  filialId,
  competencia,
  tipo,
  buffer,
  arquivoNome
}) {

  if (
    !cliente ||
    typeof cliente.rpc !== "function" ||
    typeof cliente.from !== "function" ||
    !Array.isArray(filiaisAutorizadas) ||
    !UUID.test(empresaId) ||
    !UUID.test(filialId) ||
    !filiaisAutorizadas.includes(filialId) ||
    !COMPETENCIA.test(competencia) ||
    !["advertencias", "acidentes"].includes(tipo)
  ) {

    throw new Error(
      "Contexto de Segurança inválido ou não autorizado"
    );

  }

  const autorizacao = await cliente.rpc(
    "pode_importar_tipo",
    { p_tipo: tipo }
  );

  if (
    autorizacao.error ||
    autorizacao.data !== true
  ) {

    throw new Error(
      "Responsável não autorizado para a fonte"
    );

  }

  const arquivo = await processarXlsxSeguranca({
    tipo,
    buffer,
    arquivoNome
  });

  if (!arquivo.valido) {

    throw new Error(
      "Planilha de Segurança possui linhas inválidas"
    );

  }

  const catalogos =
    await carregarCatalogosCorporativosRh0034(
      cliente,
      [filialId]
    );

  if (
    catalogos.paginasCompletas !== true ||
    catalogos.somenteLeitura !== true ||
    catalogos.coberturaGlobalVerificada !== false ||
    catalogos.filiais.length !== 1 ||
    catalogos.filiais[0].id !== filialId ||
    catalogos.filiais[0].empresa_id !== empresaId
  ) {

    throw new Error(
      "Empresa ou filial divergente"
    );

  }

  const porMatricula = new Map();

  for (const pessoa of catalogos.colaboradores) {

    if (
      !UUID.test(pessoa.id) ||
      pessoa.empresa_id !== empresaId ||
      pessoa.filial_id !== filialId ||
      typeof pessoa.matricula !== "string" ||
      porMatricula.has(pessoa.matricula)
    ) {

      throw new Error(
        "Cadastro ambíguo ou fora do escopo"
      );

    }

    porMatricula.set(
      pessoa.matricula,
      pessoa
    );

  }

  const idsParticipantes =
    catalogos.colaboradores
      .filter(p =>
        p.participa_programa === true
      )
      .map(p => p.id);

  if (idsParticipantes.length === 0) {

    throw new Error(
      "Filial sem participantes para homologação"
    );

  }

  const historico =
    await carregarHistoricoCategorias(
      cliente,
      idsParticipantes
    );

  if (
    historico.paginasCompletas !== true ||
    historico.somenteLeitura !== true ||
    historico.gravacaoExecutada !== false
  ) {

    throw new Error(
      "Histórico de categorias indisponível"
    );

  }

  const categorias = await cliente
    .from("categorias")
    .select("id,nome")
    .order("id", { ascending: true });

  if (
    categorias.error ||
    !Array.isArray(categorias.data) ||
    categorias.data.length !== 8
  ) {

    throw new Error(
      "Catálogo de categorias indisponível"
    );

  }

  const categoriasValidas = new Set(
    categorias.data.map(c => c.id)
  );

  const historicosPorPessoa = new Map();

  for (const h of historico.registros) {

    if (!historicosPorPessoa.has(h.colaborador_id)) {

      historicosPorPessoa.set(
        h.colaborador_id,
        []
      );

    }

    historicosPorPessoa
      .get(h.colaborador_id)
      .push(h);

  }

  const participantes = [];

  for (const pessoa of catalogos.colaboradores) {

    if (pessoa.participa_programa !== true) {

      continue;

    }

    const vigentes = (
      historicosPorPessoa.get(pessoa.id) || []
    ).filter(h =>

      h.competencia_inicio <= competencia &&

      (
        h.competencia_fim === null ||
        h.competencia_fim >= competencia
      )

    );

    if (
      vigentes.length !== 1 ||
      !categoriasValidas.has(
        vigentes[0].categoria_id
      )
    ) {

      throw new Error(
        "Participante sem categoria histórica inequívoca"
      );

    }

    participantes.push({

      colaboradorId: pessoa.id,

      matricula: pessoa.matricula,

      categoriaId: vigentes[0].categoria_id

    });

  }

  const participantesPorId = new Map(
    participantes.map(
      p => [p.colaboradorId, p]
    )
  );

  const registros = [];

  for (const linha of arquivo.registros) {

    const pessoa = porMatricula.get(
      linha.matricula
    );

    if (!pessoa) {

      throw new Error(
        "Linha " + linha.linha +
        ": matrícula não localizada na filial"
      );

    }

    if (
      !participantesPorId.has(pessoa.id)
    ) {

      throw new Error(
        "Linha " + linha.linha +
        ": colaborador não participante"
      );

    }

    if (
      normalizarNome(pessoa.nome) !==
      normalizarNome(linha.nome)
    ) {

      throw new Error(
        "Linha " + linha.linha +
        ": nome divergente do cadastro"
      );

    }

    registros.push({

      linha: linha.linha,

      colaboradorId: pessoa.id,

      empresaId,

      filialId,

      competencia,

      tipo: linha.tipo,

      descricao: linha.descricao

    });

  }

  participantes.sort(
    (a, b) =>
      a.colaboradorId.localeCompare(
        b.colaboradorId
      )
  );

  return {

    tipo,
    empresaId,
    filialId,
    competencia,
    arquivoNome,

    sha256: arquivo.sha256,

    quantidade: registros.length,

    registros,

    participantes,

    somentePreparacao: true,

    fonteFechada: false,

    coberturaGlobalVerificada: false,

    necessitaRevalidacaoTransacional: true,

    gravacaoExecutada: false,

    podeGravar: false

  };

}

module.exports = {
  conciliarXlsxSeguranca
};
