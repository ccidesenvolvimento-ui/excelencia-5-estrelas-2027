"use strict";

const assert = require("node:assert/strict");

const {
  randomBytes
} = require("node:crypto");

const {
  VALIDADE_MS,
  emitirComprovanteClassificacao: emitir,
  verificarComprovanteConfirmacao: confirmar,
  verificarComprovanteRecuperacao: recuperar
} = require(
  "./rh0034/vinculo-classificacao-piloto.cjs"
);

const chave =
  randomBytes(32).toString("hex");

const outraChave =
  randomBytes(32).toString("hex");

const usuarioId =
  "85000000-0000-4000-8000-000000000003";

const outroUsuario =
  "85000000-0000-4000-8000-000000000001";

const filialId =
  "85000000-0000-4000-8000-000000000011";

const outraFilial =
  "85000000-0000-4000-8000-000000000012";

const colaboradorId =
  "84000000-0000-4000-8000-000000000099";

const outroColaborador =
  "84000000-0000-4000-8000-000000000098";

const agora = 1796800000000;

const entrada = {

  colaboradorId,

  decisao: {
    tipo: "automatica",
    categoriaId: 6
  },

  motivo:
    "Justificativa ficticia de homologacao"

};

const emissao = {

  chave,
  usuarioId,
  filialId,
  entrada,
  agora

};

const emitido = emitir(emissao);

const referencia = {

  colaboradorId,
  operacaoId: emitido.operacaoId

};

const contexto = {

  chave,
  usuarioId,
  filiais: [filialId],
  referencia,
  comprovante: emitido.comprovante,
  entrada,
  agora

};

let total = 0;

function teste(nome, executar) {

  executar();

  total++;

  console.log(
    `APROVADO [${total}]: ${nome}`
  );

}

teste("Emissao com UUID v4", () => {

  assert.match(
    emitido.operacaoId,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
  );

});

teste("Identificadores independentes", () => {

  assert.notEqual(
    emitir(emissao).operacaoId,
    emitido.operacaoId
  );

});

teste("Emissao nao autoriza escrita", () => {

  assert.equal(emitido.podeGravar, false);

  assert.equal(
    emitido.gravacaoExecutada,
    false
  );

});

teste("Confirmacao valida", () => {

  const r = confirmar(contexto);

  assert.equal(r.vinculoVerificado, true);

  assert.equal(
    r.operacaoId,
    referencia.operacaoId
  );

  assert.equal(r.podeGravar, false);

});

teste("Recuperacao valida", () => {

  assert.equal(
    recuperar(contexto).vinculoVerificado,
    true
  );

});

teste("Validade de cinco minutos", () => {

  assert.equal(VALIDADE_MS, 300000);

  assert.equal(
    emitido.expiraEm,
    agora + VALIDADE_MS
  );

});

teste("Confirmacao imediatamente antes da expiracao", () => {

  assert.equal(
    confirmar({
      ...contexto,
      agora: emitido.expiraEm - 1
    }).vinculoVerificado,
    true
  );

});

teste("Confirmacao expirada bloqueada", () => {

  assert.throws(() => confirmar({

    ...contexto,

    agora: emitido.expiraEm

  }));

});

teste("Recuperacao apos expiracao permitida", () => {

  const r = recuperar({

    ...contexto,

    agora: emitido.expiraEm + 86400000

  });

  assert.equal(
    r.prazoConfirmacaoExpirado,
    true
  );

  assert.equal(r.podeGravar, false);

  assert.equal(
    r.reenvioAutomaticoPermitido,
    false
  );

});

const contextosInvalidos = [

  [
    "Outro usuario",
    { usuarioId: outroUsuario }
  ],

  [
    "Filial nao autorizada",
    { filiais: [outraFilial] }
  ],

  [
    "Escopo vazio",
    { filiais: [] }
  ],

  [
    "Outra chave",
    { chave: outraChave }
  ],

  [
    "Chave curta",
    { chave: "1234" }
  ],

  [
    "Comprovante ausente",
    { comprovante: undefined }
  ],

  [
    "Comprovante excessivo",
    { comprovante: "a".repeat(2049) }
  ],

  [
    "Comprovante malformado",
    { comprovante: "a.b.c" }
  ],

  [
    "Assinatura adulterada",
    {
      comprovante:
        emitido.comprovante.slice(0, -1) +
        (
          emitido.comprovante.endsWith("a")
            ? "b"
            : "a"
        )
    }
  ],

  [
    "Colaborador divergente",
    {
      referencia: {
        ...referencia,
        colaboradorId: outroColaborador
      }
    }
  ],

  [
    "Operacao divergente",
    {
      referencia: {
        ...referencia,
        operacaoId:
          emitir(emissao).operacaoId
      }
    }
  ],

  [
    "Identidade externa na referencia",
    {
      referencia: {
        ...referencia,
        usuarioId: outroUsuario
      }
    }
  ],

  [
    "Emissao no futuro",
    { agora: agora - 1 }
  ],

  [
    "Relogio invalido",
    { agora: NaN }
  ]

];

for (const [nome, alteracoes] of contextosInvalidos) {

  teste(`${nome}: confirmacao bloqueada`, () => {

    assert.throws(() => confirmar({

      ...contexto,
      ...alteracoes

    }));

  });

  teste(`${nome}: recuperacao bloqueada`, () => {

    assert.throws(() => recuperar({

      ...contexto,
      ...alteracoes

    }));

  });

}

const decisoesInvalidas = [

  [
    "Categoria alterada",
    {
      ...entrada,
      decisao: {
        tipo: "automatica",
        categoriaId: 8
      }
    }
  ],

  [
    "Tipo alterado",
    {
      ...entrada,
      decisao: {
        tipo: "manual",
        categoriaId: 6
      }
    }
  ],

  [
    "Justificativa alterada",
    {
      ...entrada,
      motivo: "Justificativa diferente da revisada"
    }
  ],

  [
    "Colaborador da decisao alterado",
    {
      ...entrada,
      colaboradorId: outroColaborador
    }
  ],

  [
    "Competencia externa",
    {
      ...entrada,
      competenciaInicio: "2027-02-01"
    }
  ]

];

for (const [nome, alterada] of decisoesInvalidas) {

  teste(nome, () => {

    assert.throws(() => confirmar({

      ...contexto,
      entrada: alterada

    }));

  });

}

teste("Justificativa original nao exposta", () => {

  const payload =
    emitido.comprovante.split(".")[0];

  const envelope = JSON.parse(
    Buffer.from(
      payload,
      "base64url"
    ).toString("utf8")
  );

  assert.equal(
    Object.keys(envelope).length,
    9
  );

  assert.match(
    envelope.decisaoSha256,
    /^[a-f0-9]{64}$/
  );

  assert.equal(
    JSON.stringify(envelope).includes(
      entrada.motivo
    ),
    false
  );

});

teste("Payload adulterado rejeitado", () => {

  const [payload, assinatura] =
    emitido.comprovante.split(".");

  const envelope = JSON.parse(
    Buffer.from(
      payload,
      "base64url"
    ).toString("utf8")
  );

  envelope.usuarioId = outroUsuario;

  const adulterado =
    Buffer.from(
      JSON.stringify(envelope)
    ).toString("base64url") +
    "." +
    assinatura;

  assert.throws(() => recuperar({

    ...contexto,

    usuarioId: outroUsuario,

    comprovante: adulterado

  }));

});

teste("Confirmacao sem comprovante de recuperacao indevido", () => {

  const r = recuperar({

    ...contexto,

    agora: emitido.expiraEm + 1

  });

  assert.equal(
    r.finalidadeVerificada,
    "recuperacao"
  );

  assert.equal(r.podeGravar, false);

  assert.throws(() => confirmar({

    ...contexto,

    agora: emitido.expiraEm + 1

  }));

});

teste("Emissao com chave invalida rejeitada", () => {

  assert.throws(() => emitir({

    ...emissao,

    chave: ""

  }));

});

teste("Emissao com usuario invalido rejeitada", () => {

  assert.throws(() => emitir({

    ...emissao,

    usuarioId: "invalido"

  }));

});

teste("Emissao com filial invalida rejeitada", () => {

  assert.throws(() => emitir({

    ...emissao,

    filialId: null

  }));

});

assert.equal(total, 48);

console.log(
  `TOTAL DE TESTES DE VINCULO: ${total}`
);

console.log(
  "SEM CONEXAO REAL COM AUTH OU POSTGRESQL."
);
