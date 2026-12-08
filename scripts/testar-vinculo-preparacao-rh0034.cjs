"use strict";

const assert = require("node:assert/strict");

const {
  VALIDADE_MS,
  emitirComprovanteRh0034,
  verificarComprovanteRh0034
} = require(
  "./rh0034/vinculo-preparacao-piloto.cjs"
);

const agora = 1800000000000;

const chave = "a".repeat(64);

const filialA =
  "85000000-0000-4000-8000-000000000011";

const filialB =
  "85000000-0000-4000-8000-000000000012";

const base = {

  chave,
  agora,

  usuarioId:
    "85000000-0000-4000-8000-000000000003",

  filiais: [filialA, filialB],

  buffer: Buffer.from(
    "rh0034-xlsx-sintetico"
  ),

  registros: [{

    coligada: "CI1350",
    filial: "CI50",
    chapa: "CI50C",
    nome: "Motorista ficticio C",
    funcao: "Motorista de Truck",
    cargo: "MOTORISTA",
    secao: "OPERACAO TESTE",
    situacao: "ATIVO"

  }]

};

let total = 0;

function aprovado(descricao) {

  total++;

  console.log(
    `APROVADO [${total}]: ${descricao}`
  );

}

const emitido =
  emitirComprovanteRh0034(base);

const verificar = alteracoes =>
  verificarComprovanteRh0034({

    ...base,

    comprovante: emitido.comprovante,

    ...alteracoes

  });

const rejeitar = (
  descricao,
  alteracoes
) => {

  assert.throws(
    () => verificar(alteracoes),
    /Comprovante RH0034 invalido/
  );

  aprovado(descricao);

};

assert.equal(
  emitido.podeConfirmar,
  false
);

assert.equal(
  emitido.gravacaoExecutada,
  false
);

assert.equal(
  emitido.expiraEm,
  agora + VALIDADE_MS
);

assert.match(
  emitido.preparacaoId,
  /^[a-f0-9]{32}$/
);

aprovado("emissao de comprovante");

const legitimo = verificar({});

assert.equal(
  legitimo.vinculoVerificado,
  true
);

assert.equal(
  legitimo.quantidade,
  1
);

assert.equal(
  legitimo.preparacaoId,
  emitido.preparacaoId
);

assert.equal(
  legitimo.gravacaoExecutada,
  false
);

aprovado("comprovante autentico");

const [payload, assinatura] =
  emitido.comprovante.split(".");

const envelope = JSON.parse(
  Buffer.from(
    payload,
    "base64url"
  ).toString("utf8")
);

assert(!Object.hasOwn(
  envelope,
  "registros"
));

assert(!Object.hasOwn(
  envelope,
  "buffer"
));

assert(!Object.hasOwn(
  envelope,
  "chave"
));

assert(
  !JSON.stringify(envelope).includes(
    base.registros[0].nome
  )
);

aprovado("comprovante sem registros cadastrais");

rejeitar(
  "bytes alterados",
  {
    buffer: Buffer.from(
      "arquivo-modificado"
    )
  }
);

rejeitar(
  "outro usuario",
  {
    usuarioId:
      "85000000-0000-4000-8000-000000000001"
  }
);

rejeitar(
  "outra chave",
  {
    chave: "b".repeat(64)
  }
);

rejeitar(
  "escopo reduzido",
  {
    filiais: [filialA]
  }
);

assert.equal(
  verificar({
    filiais: [filialB, filialA]
  }).vinculoVerificado,
  true
);

aprovado("ordem das filiais irrelevante");

rejeitar(
  "filiais duplicadas",
  {
    filiais: [
      filialA,
      filialA,
      filialB
    ]
  }
);

for (const [campo, valor] of [

  ["nome", "Nome adulterado"],
  ["chapa", "OUTRA"],
  ["funcao", "Manobrista"],
  ["cargo", "ADMINISTRATIVO"],
  ["filial", "CI999"],
  ["coligada", "CI9999"],
  ["secao", "OUTRA SECAO"],
  ["situacao", "INATIVO"]

]) {

  rejeitar(
    "registro alterado: " + campo,
    {

      registros: [{

        ...base.registros[0],

        [campo]: valor

      }]

    }
  );

}

rejeitar(
  "quantidade alterada",
  {

    registros: [

      ...base.registros,

      {
        ...base.registros[0],
        chapa: "CI50D"
      }

    ]

  }
);

const adulterado = Buffer.from(

  JSON.stringify({

    ...envelope,

    quantidade: 99

  }),

  "utf8"

).toString("base64url");

rejeitar(
  "envelope adulterado",
  {
    comprovante:
      adulterado + "." + assinatura
  }
);

const assinaturaInvalida =
  assinatura.slice(0, -1) +
  (
    assinatura.endsWith("a")
      ? "b"
      : "a"
  );

rejeitar(
  "assinatura adulterada",
  {
    comprovante:
      payload + "." + assinaturaInvalida
  }
);

assert.equal(

  verificar({
    agora: agora + VALIDADE_MS - 1
  }).vinculoVerificado,

  true

);

aprovado("ultimo instante de validade");

rejeitar(
  "expiracao exata",
  {
    agora: agora + VALIDADE_MS
  }
);

rejeitar(
  "expiracao posterior",
  {
    agora: agora + VALIDADE_MS + 1
  }
);

rejeitar(
  "emissao futura",
  {
    agora: agora - 1
  }
);

rejeitar(
  "comprovante ausente",
  {
    comprovante: ""
  }
);

rejeitar(
  "chave curta",
  {
    chave: "curta"
  }
);

const nova =
  emitirComprovanteRh0034(base);

assert.notEqual(

  nova.preparacaoId,

  emitido.preparacaoId

);

aprovado("identificador exclusivo por preparacao");

// A verificacao criptografica nao impede,
// isoladamente, a reutilizacao de um comprovante.

assert.equal(
  verificar({}).vinculoVerificado,
  true
);

assert.equal(
  verificar({}).vinculoVerificado,
  true
);

aprovado("reutilizacao identificada como limite conhecido");

assert.equal(total, 28);

console.log(
  "TOTAL DE TESTES: " + total
);

console.log(
  "REPLAY AINDA EXIGE CONTROLE TRANSACIONAL"
);

console.log(
  "SEM AUTORIZACAO DE GRAVACAO"
);
