"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");

const {
  criarVinculoPreparacaoNotas,
} = require("./importacoes/vincular-preparacao-notas.cjs");

const {
  revalidarReenvioNotas,
} = require("./importacoes/revalidar-reenvio-notas.cjs");

const USUARIO =
  "80000000-0000-4000-8000-000000000001";

const OUTRO =
  "80000000-0000-4000-8000-000000000002";

const PESSOA =
  "80000000-0000-4000-8000-000000000021";

const FILIAL =
  "80000000-0000-4000-8000-000000000011";

const CHAVE = Buffer.alloc(32, 0x51);

// Fixture sintetica ZIP, nao um XLSX real.
// O teste aqui e do contrato interno de reenvio.
const ORIGINAL = Buffer.from(
  "504b03045245454e56494f2d464943544943494f",
  "hex"
);

function lote() {
  return {
    tipo: "produtividade",
    arquivoNome: "produtividade.xlsx",
    sha256: createHash("sha256")
      .update(ORIGINAL)
      .digest("hex"),
    quantidade: 1,
    novasPotenciais: 1,
    registros: [{
      linha: 3,
      colaboradorId: PESSOA,
      filialId: FILIAL,
      competencia: "2027-01-01",
      segmento: "Florestal",
      nota: 85.29,
      fonteDirigibilidade: null,
    }],
    somentePreparacao: true,
    prontoParaRevalidacaoTransacional: true,
    comparacaoNotasVisiveisConcluida: true,
    necessitaAutorizacaoTransacional: true,
    necessitaRevalidacaoTransacional: true,
    coberturaGlobalVerificada: false,
    podeGravar: false,
    gravacaoExecutada: false,
  };
}

function clonar(valor) {
  return JSON.parse(JSON.stringify(valor));
}

const vinculo = criarVinculoPreparacaoNotas({
  usuarioId: USUARIO,
  buffer: ORIGINAL,
  lote: lote(),
  chave: CHAVE,
});

async function testar(nome, alteracoes, sucesso = false) {
  const argumentos = {
    usuarioId: USUARIO,
    buffer: Buffer.from(ORIGINAL),
    vinculoConfiavel: clonar(vinculo),
    chave: CHAVE,
    reconstruir: async () => lote(),
    ...alteracoes,
  };

  if (sucesso) {
    const resultado = await revalidarReenvioNotas(
      argumentos
    );

    assert.equal(
      resultado.integridadeLocalVerificada,
      true
    );
    assert.equal(resultado.quantidade, 1);
    assert.equal(resultado.podeGravar, false);
    assert.equal(resultado.gravacaoExecutada, false);
    assert.equal(resultado.registros, undefined);
    assert.equal(resultado.assinatura, undefined);
  } else {
    await assert.rejects(
      () => revalidarReenvioNotas(argumentos)
    );
  }

  console.log("APROVADO:", nome);
}

async function executar() {
  await testar("reenvio autentico", {}, true);

  const alterado = Buffer.from(ORIGINAL);
  alterado[alterado.length - 1] ^= 1;

  await testar("bytes alterados", {
    buffer: alterado,
    reconstruir: async () => {
      throw new Error(
        "Nao deveria reconstruir bytes divergentes."
      );
    },
  });

  await testar("outro usuario", {
    usuarioId: OUTRO,
  });

  await testar("outra chave", {
    chave: Buffer.alloc(32, 0x52),
  });

  await testar("nome alterado", {
    reconstruir: async () => ({
      ...lote(),
      arquivoNome: "outro.xlsx",
    }),
  });

  await testar("pilar alterado", {
    reconstruir: async () => ({
      ...lote(),
      tipo: "jornada",
    }),
  });

  await testar("nota adulterada", {
    reconstruir: async () => {
      const dados = lote();
      dados.registros[0].nota = 99;
      return dados;
    },
  });

  await testar("colaborador adulterado", {
    reconstruir: async () => {
      const dados = lote();
      dados.registros[0].colaboradorId = OUTRO;
      return dados;
    },
  });

  await testar("competencia alterada", {
    reconstruir: async () => {
      const dados = lote();
      dados.registros[0].competencia =
        "2027-02-01";
      return dados;
    },
  });

  await testar("assinatura adulterada", {
    vinculoConfiavel: {
      ...vinculo,
      assinatura: "0".repeat(64),
    },
  });

  await testar("sem vinculo", {
    vinculoConfiavel: null,
  });

  await testar("sem chave", {
    chave: null,
  });

  await testar("sem reconstrucao", {
    reconstruir: null,
  });

  console.log("REVALIDACAO ISOLADA APROVADA.");
  console.log("NENHUMA RPC EXECUTADA.");
  console.log("NENHUMA GRAVACAO EXECUTADA.");
}

executar().catch(erro => {
  console.error("FALHA REVALIDACAO:", erro);
  process.exitCode = 1;
});
