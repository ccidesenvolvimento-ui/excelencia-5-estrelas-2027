"use strict";

const assert = require("node:assert/strict");

const {
  criarVinculoPreparacaoNotas,
  verificarVinculoPreparacaoNotas,
} = require(
  "./importacoes/vincular-preparacao-notas.cjs"
);

const { createHash } = require("node:crypto");

const USUARIO =
  "80000000-0000-4000-8000-000000000001";

const OUTRO_USUARIO =
  "80000000-0000-4000-8000-000000000002";

const PESSOA =
  "80000000-0000-4000-8000-000000000021";

const FILIAL =
  "80000000-0000-4000-8000-000000000011";

const CHAVE = Buffer.alloc(32, 0x51);
const OUTRA_CHAVE = Buffer.alloc(32, 0x52);

// Bytes ficticios com assinatura ZIP.
// Este teste avalia o vinculo, nao a leitura XLSX.
// A validacao real do XLSX ja ocorre no orquestrador.
const ORIGINAL = Buffer.from(
  "504b03045052455041524143414f2d4649435449434941",
  "hex"
);

function clonar(valor) {
  return JSON.parse(JSON.stringify(valor));
}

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

function entrada(alteracoes = {}) {
  return {
    usuarioId: USUARIO,
    buffer: Buffer.from(ORIGINAL),
    lote: lote(),
    chave: CHAVE,
    ...alteracoes,
  };
}

function rejeitar(nome, executar) {
  assert.throws(executar, Error);
  console.log("APROVADO:", nome);
}

function executar() {
  const original = entrada();

  const vinculo = criarVinculoPreparacaoNotas(original);

  assert.equal(vinculo.usuarioId, USUARIO);
  assert.equal(vinculo.quantidade, 1);
  assert.match(vinculo.sha256, /^[a-f0-9]{64}$/);
  assert.match(vinculo.assinatura, /^[a-f0-9]{64}$/);
  assert.equal(vinculo.registros, undefined);
  assert.equal(vinculo.podeGravar, false);
  assert.equal(vinculo.gravacaoExecutada, false);

  const validado = verificarVinculoPreparacaoNotas(
    vinculo,
    entrada()
  );

  assert.equal(
    validado.integridadeLocalVerificada,
    true
  );
  assert.equal(validado.podeGravar, false);
  assert.equal(validado.gravacaoExecutada, false);
  assert.equal(
    validado.necessitaRevalidacaoTransacional,
    true
  );

  console.log("APROVADO: vinculo autentico.");
  console.log("APROVADO: sem registros no comprovante.");
  console.log("APROVADO: sem permissao de gravacao.");

  const arquivoAlterado = Buffer.from(ORIGINAL);
  arquivoAlterado[arquivoAlterado.length - 1] ^= 1;

  rejeitar("bytes alterados bloqueados", () =>
    verificarVinculoPreparacaoNotas(
      vinculo,
      entrada({ buffer: arquivoAlterado })
    )
  );

  const notaAlterada = lote();
  notaAlterada.registros[0].nota = 99;

  rejeitar("nota adulterada bloqueada", () =>
    verificarVinculoPreparacaoNotas(
      vinculo,
      entrada({ lote: notaAlterada })
    )
  );

  const pessoaAlterada = lote();
  pessoaAlterada.registros[0].colaboradorId =
    "80000000-0000-4000-8000-000000000099";

  rejeitar("colaborador adulterado bloqueado", () =>
    verificarVinculoPreparacaoNotas(
      vinculo,
      entrada({ lote: pessoaAlterada })
    )
  );

  const competenciaAlterada = lote();
  competenciaAlterada.registros[0].competencia =
    "2027-02-01";

  rejeitar("competencia alterada bloqueada", () =>
    verificarVinculoPreparacaoNotas(
      vinculo,
      entrada({ lote: competenciaAlterada })
    )
  );

  rejeitar("outro usuario bloqueado", () =>
    verificarVinculoPreparacaoNotas(
      vinculo,
      entrada({ usuarioId: OUTRO_USUARIO })
    )
  );

  rejeitar("outra chave bloqueada", () =>
    verificarVinculoPreparacaoNotas(
      vinculo,
      entrada({ chave: OUTRA_CHAVE })
    )
  );

  const nomeAlterado = lote();
  nomeAlterado.arquivoNome = "outro.xlsx";

  rejeitar("nome do arquivo alterado", () =>
    verificarVinculoPreparacaoNotas(
      vinculo,
      entrada({ lote: nomeAlterado })
    )
  );

  const tipoAlterado = lote();
  tipoAlterado.tipo = "jornada";

  rejeitar("pilar alterado bloqueado", () =>
    verificarVinculoPreparacaoNotas(
      vinculo,
      entrada({ lote: tipoAlterado })
    )
  );

  const assinaturaAlterada = clonar(vinculo);
  assinaturaAlterada.assinatura = "0".repeat(64);

  rejeitar("assinatura adulterada bloqueada", () =>
    verificarVinculoPreparacaoNotas(
      assinaturaAlterada,
      entrada()
    )
  );

  const resumoAlterado = clonar(vinculo);
  resumoAlterado.resumoRegistros = "0".repeat(64);

  rejeitar("resumo adulterado bloqueado", () =>
    verificarVinculoPreparacaoNotas(
      resumoAlterado,
      entrada()
    )
  );

  const hashIncorreto = lote();
  hashIncorreto.sha256 = "0".repeat(64);

  rejeitar("hash original divergente", () =>
    criarVinculoPreparacaoNotas(
      entrada({ lote: hashIncorreto })
    )
  );

  const chaveCurta = Buffer.alloc(8);

  rejeitar("chave curta bloqueada", () =>
    criarVinculoPreparacaoNotas(
      entrada({ chave: chaveCurta })
    )
  );

  const naoVerificado = lote();
  naoVerificado.comparacaoNotasVisiveisConcluida = false;

  rejeitar("lote nao verificado bloqueado", () =>
    criarVinculoPreparacaoNotas(
      entrada({ lote: naoVerificado })
    )
  );

  console.log("TESTES DE INTEGRIDADE APROVADOS.");
  console.log("NENHUMA RPC OU GRAVACAO EXECUTADA.");
}

executar();
