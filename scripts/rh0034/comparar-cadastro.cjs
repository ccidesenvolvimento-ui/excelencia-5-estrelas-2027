"use strict";

const {
  classificarParticipacaoRh0034,
} = require("./classificar-participacao.cjs");

/**
 * Comparação técnica RH0034.
 * Não acessa bancos, não executa escritas e não
 * devolve dados pessoais na saída.
 *
 * Os catálogos deverão vir de consultas autenticadas
 * e limitadas pelo RLS na integração futura.
 */

function compararCadastroRh0034(
  registros,
  empresas,
  filiais,
  colaboradores,
  filiaisAutorizadas
) {
  if (
    !Array.isArray(registros) ||
    !Array.isArray(empresas) ||
    !Array.isArray(filiais) ||
    !Array.isArray(colaboradores) ||
    !Array.isArray(filiaisAutorizadas)
  ) {
    throw new Error("Catálogos inválidos.");
  }

  const autorizadas = new Set(filiaisAutorizadas);
  const empresasPorCodigo = new Map();
  const filiaisPorChave = new Map();
  const colaboradoresPorChave = new Map();

  function inserirUnico(mapa, chave, valor) {
    if (!chave || mapa.has(chave)) {
      throw new Error("Catálogo inconsistente ou duplicado.");
    }
    mapa.set(chave, valor);
  }

  for (const empresa of empresas) {
    if (
      !empresa?.id ||
      typeof empresa.codigo !== "string" ||
      !empresa.codigo.trim()
    ) {
      throw new Error("Empresa sem identificação.");
    }

    inserirUnico(
      empresasPorCodigo,
      empresa.codigo.trim(),
      empresa
    );
  }

  for (const filial of filiais) {
    if (
      !filial?.id ||
      !filial.empresa_id ||
      typeof filial.codigo !== "string" ||
      !filial.codigo.trim()
    ) {
      throw new Error("Filial sem código identificável.");
    }

    inserirUnico(
      filiaisPorChave,
      JSON.stringify([
        filial.empresa_id,
        filial.codigo.trim(),
      ]),
      filial
    );
  }

  for (const pessoa of colaboradores) {
    if (
      !pessoa?.id ||
      !pessoa.empresa_id ||
      typeof pessoa.matricula !== "string" ||
      !pessoa.matricula.trim()
    ) {
      throw new Error("Cadastro inconsistente.");
    }

    inserirUnico(
      colaboradoresPorChave,
      JSON.stringify([
        pessoa.empresa_id,
        pessoa.matricula.trim(),
      ]),
      pessoa
    );
  }

  let inclusoes = 0;
  let inclusoesPotenciais = 0;
  let atualizacoes = 0;
  let semAlteracoes = 0;
  let conflitosManuais = 0;
  let classificacoesManuaisCompativeis = 0;
  const triagem = {
    categoriaTruckToco: 0,
    categoriaOperadores: 0,
    naoParticipantes: 0,
    pendentes: 0,
  };

  const erros = [];
  const vistos = new Set();

  for (const registro of registros) {
    const linha = Number.isSafeInteger(registro?.linha)
      ? registro.linha
      : 0;

    const problemas = [];

    const empresa = empresasPorCodigo.get(
      registro?.coligada?.trim?.()
    );

    if (!empresa) {
      problemas.push("Coligada não cadastrada.");
    }

    const filial = empresa
      ? filiaisPorChave.get(JSON.stringify([
          empresa.id,
          registro?.filial?.trim?.(),
        ]))
      : null;

    if (empresa && !filial) {
      problemas.push("Filial não vinculada à coligada.");
    }

    if (filial && !autorizadas.has(filial.id)) {
      problemas.push("Filial fora do escopo autorizado.");
    }

    const matricula = registro?.chapa?.trim?.();

    if (!matricula) {
      problemas.push("Matrícula inválida.");
    }

    const chave = empresa && matricula
      ? JSON.stringify([empresa.id, matricula])
      : null;

    if (chave) {
      if (vistos.has(chave)) {
        problemas.push("Matrícula duplicada no lote.");
      }
      vistos.add(chave);
    }

    const existente = chave
      ? colaboradoresPorChave.get(chave)
      : null;

    if (
      existente &&
      (
        !existente.filial_id ||
        !autorizadas.has(existente.filial_id)
      )
    ) {
      problemas.push(
        "Cadastro existente fora do escopo autorizado."
      );
    }

    if (problemas.length) {
      erros.push({ linha, problemas });
      continue;
    }

    const decisao = classificarParticipacaoRh0034(registro);

    // Uma regra automatica nao pode substituir uma decisao manual.
    if (existente?.categorizacao_status === "manual") {
      const categoriaManual = existente.categoria_id;

      const conflitoCategoria =
        decisao.situacao === "classificado" &&
        categoriaManual !== decisao.categoriaId;

      const conflitoExclusao =
        decisao.situacao === "nao_participa" &&
        existente.participa_programa === true;

      if (conflitoCategoria || conflitoExclusao) {
        conflitosManuais++;
        erros.push({
          linha,
          problemas: [
            "Classificacao manual exige revisao autorizada.",
          ],
        });
        continue;
      }

      classificacoesManuaisCompativeis++;
    }

    if (decisao.situacao === "nao_participa") {
      triagem.naoParticipantes++;
    } else if (decisao.categoriaId === 6) {
      triagem.categoriaTruckToco++;
    } else if (decisao.categoriaId === 8) {
      triagem.categoriaOperadores++;
    } else {
      triagem.pendentes++;
    }

    if (!existente) {
      // A RLS pode ocultar cadastros de outras filiais.
      // Esta identificacao nao comprova ausencia global.
      inclusoesPotenciais++;
      continue;
    }

    const campos = [
      ["nome", "nome"],
      ["funcao", "funcao"],
      ["secao", "secao"],
      ["situacao", "situacao_rh"],
    ];

    const alterouDados = campos.some(
      ([origem, destino]) =>
        String(registro[origem] ?? "").trim() !==
        String(existente[destino] ?? "").trim()
    );

    if (
      alterouDados ||
      existente.filial_id !== filial.id
    ) {
      atualizacoes++;
    } else {
      semAlteracoes++;
    }
  }

  return {
    totalAnalisado: registros.length,
    inclusoes,
    inclusoesConfirmadas: 0,
    inclusoesPotenciais,
    coberturaGlobalVerificada: false,
    comparacaoConclusiva: inclusoesPotenciais === 0,
    atualizacoes,
    semAlteracoes,
    bloqueados: erros.length,
    conflitosManuais,
    classificacoesManuaisCompativeis,
    triagem,
    erros,
    comparacaoTecnica: true,
    podeConfirmar: false,
    gravacaoExecutada: false,
  };
}

module.exports = { compararCadastroRh0034 };
