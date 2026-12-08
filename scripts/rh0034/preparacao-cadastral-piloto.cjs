"use strict";

// Modulo interno de homologacao.
// Nao receber contexto ou catalogos do navegador.
// Ainda nao autoriza persistencia.

const {
  createHash,
  createHmac
} = require("node:crypto");

const {
  processarXlsxRh0034
} = require("./processar-xlsx.cjs");

const {
  compararCadastroRh0034
} = require("./comparar-cadastro.cjs");

const {
  carregarCatalogosCorporativosRh0034
} = require("./carregar-catalogos-corporativos.cjs");

const {
  executarLeituraPiloto
} = require("../importacoes/transacao-leitura-piloto.cjs");

const {
  emitirVinculoXlsxRh0034,
  verificarVinculoXlsxRh0034,
  homologarReenvioXlsxRh0034
} = require("./revalidar-xlsx-piloto.cjs");

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizarEscopo(filiais) {

  if (
    !Array.isArray(filiais) ||
    filiais.length === 0 ||
    !filiais.every(
      id => typeof id === "string" &&
        UUID.test(id)
    )
  ) {

    throw new Error("Escopo RH0034 invalido.");

  }

  const ids = filiais.map(
    id => id.toLowerCase()
  ).sort();

  if (
    new Set(ids).size !== ids.length
  ) {

    throw new Error("Escopo RH0034 duplicado.");

  }

  return ids;

}

function copiarContexto(contexto) {

  if (
    !contexto ||
    contexto.administrador !== true ||
    typeof contexto.usuarioId !== "string" ||
    !UUID.test(contexto.usuarioId) ||
    !Array.isArray(contexto.permissoes) ||
    !contexto.permissoes.includes("RH0034:Visualizar")
  ) {

    throw new Error(
      "Contexto RH0034 nao autorizado."
    );

  }

  return {

    usuarioId: contexto.usuarioId.toLowerCase(),

    administrador: true,

    permissoes: [...contexto.permissoes],

    filiais: normalizarEscopo(
      contexto.filiais
    )

  };

}

// Serializacao deterministica dos dados.
// Nao depender da ordem de propriedades.

function canonico(valor) {

  if (
    valor === null ||
    typeof valor === "string" ||
    typeof valor === "boolean"
  ) {

    return JSON.stringify(valor);

  }

  if (
    typeof valor === "number" &&
    Number.isFinite(valor)
  ) {

    return JSON.stringify(valor);

  }

  if (Array.isArray(valor)) {

    return "[" +
      valor.map(canonico).join(",") +
      "]";

  }

  if (
    valor &&
    typeof valor === "object" &&
    (
      Object.getPrototypeOf(valor) ===
        Object.prototype ||
      Object.getPrototypeOf(valor) === null
    )
  ) {

    return "{" +

      Object.keys(valor)
        .sort()
        .map(chave =>

          JSON.stringify(chave) +
          ":" +
          canonico(valor[chave])

        )
        .join(",") +

      "}";

  }

  throw new Error(
    "Valor cadastral nao canonizavel."
  );

}

function ordenarCatalogo(linhas) {

  if (!Array.isArray(linhas)) {

    throw new Error("Catalogo invalido.");

  }

  return linhas.map(
    linha => canonico(linha)
  ).sort();

}

function calcularEstadoCadastral({
  catalogos,
  comparacao,
  filiais
}) {

  if (
    !catalogos ||
    catalogos.paginasCompletas !== true ||
    catalogos.somenteLeitura !== true ||
    catalogos.coberturaGlobalVerificada !== false
  ) {

    throw new Error(
      "Cobertura cadastral invalida."
    );

  }

  const escopo = normalizarEscopo(filiais);

  const escopoConsultado =
    normalizarEscopo(
      catalogos.filiaisAutorizadas
    );

  if (
    canonico(escopo) !==
    canonico(escopoConsultado)
  ) {

    throw new Error(
      "Escopo cadastral divergente."
    );

  }

  const estado = {

    versao: 1,

    escopo,

    empresas: ordenarCatalogo(
      catalogos.empresas
    ),

    filiais: ordenarCatalogo(
      catalogos.filiais
    ),

    colaboradores: ordenarCatalogo(
      catalogos.colaboradores
    ),

    comparacao

  };

  return createHash("sha256")
    .update(canonico(estado))
    .digest("hex");

}

function derivarChave(chave, estadoSha256) {

  if (
    typeof chave !== "string" ||
    !/^[a-f0-9]{64}$/.test(chave) ||
    typeof estadoSha256 !== "string" ||
    !/^[a-f0-9]{64}$/.test(estadoSha256)
  ) {

    throw new Error(
      "Configuracao criptografica RH0034 invalida."
    );

  }

  return createHmac(
    "sha256",
    Buffer.from(chave, "hex")
  )
    .update(
      "excelencia2027:rh0034:estado-cadastral:v1"
    )
    .update("\0")
    .update(estadoSha256)
    .digest("hex");

}

async function consultarCatalogos({
  contexto,
  env
}) {

  return executarLeituraPiloto({

    env,

    usuarioId: contexto.usuarioId,

    executar: async cliente => {

      const permissao =
        await cliente.rpc(
          "pode_importar_tipo",
          { p_tipo: "rh0034" }
        );

      if (
        permissao.error ||
        permissao.data !== true
      ) {

        throw new Error(
          "Importacao RH0034 nao autorizada."
        );

      }

      return carregarCatalogosCorporativosRh0034(

        cliente,

        contexto.filiais

      );

    }

  });

}

async function prepararEstado({
  contexto,
  buffer,
  env
}) {

  const identidade =
    copiarContexto(contexto);

  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length < 4 ||
    buffer.length > 15 * 1024 * 1024 ||
    buffer.subarray(0, 4).toString("hex") !==
      "504b0304"
  ) {

    throw new Error("Arquivo RH0034 invalido.");

  }

  const arquivo = Buffer.from(buffer);

  const resultado =
    await processarXlsxRh0034(arquivo);

  if (
    !resultado ||
    resultado.linhasComErro !== 0 ||
    resultado.colaboradoresComDivergencia !== 0 ||
    !Number.isSafeInteger(resultado.linhasValidas) ||
    resultado.linhasValidas <= 0 ||
    !Array.isArray(resultado.registros) ||
    resultado.registros.length !==
      resultado.linhasValidas
  ) {

    throw new Error(
      "Registros RH0034 invalidos."
    );

  }

  const catalogos =
    await consultarCatalogos({

      contexto: identidade,
      env

    });

  const comparacao =
    compararCadastroRh0034(

      resultado.registros,

      catalogos.empresas,

      catalogos.filiais,

      catalogos.colaboradores,

      catalogos.filiaisAutorizadas

    );

  const contadores = [

    comparacao.inclusoesPotenciais,

    comparacao.atualizacoes,

    comparacao.semAlteracoes,

    comparacao.bloqueados

  ];

  if (
    !contadores.every(
      n => Number.isSafeInteger(n) && n >= 0
    ) ||
    contadores.reduce(
      (soma, n) => soma + n, 0
    ) !== resultado.linhasValidas ||
    comparacao.totalAnalisado !==
      resultado.linhasValidas ||
    comparacao.inclusoesConfirmadas !== 0 ||
    comparacao.bloqueados !== 0 ||
    comparacao.conflitosManuais !== 0 ||
    comparacao.coberturaGlobalVerificada !== false ||
    comparacao.gravacaoExecutada !== false ||
    comparacao.podeConfirmar !== false
  ) {

    throw new Error(
      "Comparacao RH0034 possui bloqueios."
    );

  }

  const resumo = {

    inclusoesPotenciais:
      comparacao.inclusoesPotenciais,

    atualizacoes:
      comparacao.atualizacoes,

    semAlteracoes:
      comparacao.semAlteracoes,

    bloqueados:
      comparacao.bloqueados,

    conflitosManuais:
      comparacao.conflitosManuais,

    classificacoesManuaisCompativeis:
      comparacao.classificacoesManuaisCompativeis

  };

  const estadoSha256 =
    calcularEstadoCadastral({

      catalogos,

      comparacao: resumo,

      filiais: identidade.filiais

    });

  return {

    contexto: identidade,

    buffer: arquivo,

    estadoSha256,

    comparacao: resumo,

    quantidade: resultado.linhasValidas

  };

}

async function prepararRh0034ComCatalogo({
  contexto,
  buffer,
  chave,
  env = process.env
} = {}) {

  const estado =
    await prepararEstado({

      contexto,
      buffer,
      env

    });

  const chaveVinculada =
    derivarChave(
      chave,
      estado.estadoSha256
    );

  const vinculo =
    await emitirVinculoXlsxRh0034({

      contexto: estado.contexto,

      buffer: estado.buffer,

      chave: chaveVinculada

    });

  return Object.freeze({

    ...vinculo,

    estadoSha256: estado.estadoSha256,

    comparacao: estado.comparacao,

    coberturaGlobalVerificada: false,

    podeConfirmar: false,

    gravacaoExecutada: false

  });

}

async function revalidarEstado({
  contexto,
  buffer,
  comprovante,
  chave,
  env
}) {

  const estado =
    await prepararEstado({

      contexto,
      buffer,
      env

    });

  const chaveVinculada =
    derivarChave(
      chave,
      estado.estadoSha256
    );

  const vinculo =
    await verificarVinculoXlsxRh0034({

      contexto: estado.contexto,

      buffer: estado.buffer,

      chave: chaveVinculada,

      comprovante

    });

  return {

    estado,

    vinculo,

    chaveVinculada

  };

}

async function verificarPreparacaoCadastralRh0034({
  contexto,
  buffer,
  comprovante,
  chave,
  env = process.env
} = {}) {

  const { estado, vinculo } =
    await revalidarEstado({

      contexto,
      buffer,
      comprovante,
      chave,
      env

    });

  return Object.freeze({

    ...vinculo,

    estadoSha256: estado.estadoSha256,

    comparacao: estado.comparacao,

    coberturaGlobalVerificada: false,

    podeConfirmar: false,

    gravacaoExecutada: false

  });

}

async function homologarPreparacaoCadastralRh0034({
  contexto,
  buffer,
  comprovante,
  chave,
  env = process.env
} = {}) {

  const {
    estado,
    chaveVinculada
  } = await revalidarEstado({

    contexto,
    buffer,
    comprovante,
    chave,
    env

  });

  const resposta =
    await homologarReenvioXlsxRh0034({

      contexto: estado.contexto,

      buffer: estado.buffer,

      comprovante,

      chave: chaveVinculada,

      env

    });

  if (
    resposta.rollbackConfirmado !== true ||
    resposta.gravacaoExecutada !== false ||
    resposta.inseridos !==
      estado.comparacao.inclusoesPotenciais ||
    resposta.atualizados !==
      estado.comparacao.atualizacoes ||
    resposta.inalterados !==
      estado.comparacao.semAlteracoes
  ) {

    throw new Error(
      "Resultado SQL divergente da comparacao."
    );

  }

  return Object.freeze({

    ...resposta,

    estadoSha256: estado.estadoSha256,

    comparacaoRevalidada: true,

    podeConfirmar: false,

    gravacaoExecutada: false

  });

}

module.exports = {

  calcularEstadoCadastral,

  derivarChave,

  prepararRh0034ComCatalogo,

  verificarPreparacaoCadastralRh0034,

  homologarPreparacaoCadastralRh0034

};
