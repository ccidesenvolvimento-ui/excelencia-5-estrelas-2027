"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  validarContextoClassificacao: validar
} = require(
  "./rh0034/validar-contexto-classificacao-piloto.cjs"
);

const usuarioId =
  "85000000-0000-4000-8000-000000000003";

const filialId =
  "85000000-0000-4000-8000-000000000011";

const colaboradorId =
  "84000000-0000-4000-8000-000000000099";

const operacaoId =
  "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";

const agora = 1796800000000;

const parametros = {
  colaboradorId,
  operacaoId
};

const contextoVerificado = {

  usuarioId,
  filialId,
  colaboradorId,
  operacaoId,

  finalidade: "confirmacao",

  expiraEm: agora + 300000

};

const entrada = {

  contextoVerificado,
  usuarioId,
  parametros,

  finalidade: "confirmacao",

  agora

};

let total = 0;

function teste(nome, executar) {

  executar();

  console.log(
    `APROVADO [${++total}]: ${nome}`
  );

}

teste("Contexto valido", () => {

  assert.equal(
    validar(entrada).filialId,
    filialId
  );

});

teste("Contexto ausente bloqueado", () => {

  assert.throws(() => validar({

    ...entrada,

    contextoVerificado: undefined

  }));

});

for (const [nome, alteracoes] of [

  [
    "Usuario divergente",
    {
      usuarioId:
        "85000000-0000-4000-8000-000000000001"
    }
  ],

  ["Filial ausente", { filialId: undefined }],

  ["Filial nula", { filialId: null }],

  ["Filial invalida", { filialId: "invalida" }],

  [
    "Colaborador divergente",
    {
      colaboradorId:
        "84000000-0000-4000-8000-000000000098"
    }
  ],

  [
    "Operacao divergente",
    {
      operacaoId:
        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2"
    }
  ],

  [
    "Finalidade divergente",
    { finalidade: "recuperacao" }
  ],

  [
    "Comprovante expirado",
    { expiraEm: agora }
  ],

  [
    "Validade ausente",
    { expiraEm: undefined }
  ],

  [
    "Validade invalida",
    { expiraEm: NaN }
  ]

]) {

  teste(nome, () => {

    assert.throws(() => validar({

      ...entrada,

      contextoVerificado: {
        ...contextoVerificado,
        ...alteracoes
      }

    }));

  });

}

teste("Recuperacao apos expiracao", () => {

  const r = validar({

    ...entrada,

    finalidade: "recuperacao",

    contextoVerificado: {

      ...contextoVerificado,

      finalidade: "recuperacao",

      expiraEm: agora - 1

    }

  });

  assert.equal(r.filialId, filialId);

});

teste("Relogio invalido", () => {

  assert.throws(() => validar({

    ...entrada,

    agora: NaN

  }));

});

teste("Resultado imutavel", () => {

  assert.ok(
    Object.isFrozen(validar(entrada))
  );

});

const raiz = path.resolve(__dirname, "..");

for (const [
  rota,
  gateway,
  funcao,
  quantidade,
  argumento
] of [

  [
    "confirmar",
    "confirmacao-classificacao-piloto.cjs",
    "confirmar_classificacao_vinculada",
    6,
    "operacaoId"
  ],

  [
    "conciliar",
    "conciliar-classificacao-piloto.cjs",
    "conciliar_classificacao_vinculada",
    3,
    "parametros.operacaoId"
  ],

  [
    "encerrar",
    "encerrar-classificacao-piloto.cjs",
    "encerrar_classificacao_vinculada",
    3,
    "parametros.operacaoId"
  ]

]) {

  const fonte = fs.readFileSync(
    path.join(
      raiz,
      "scripts/rh0034",
      gateway
    ),
    "utf8"
  );

  const http = fs.readFileSync(
    path.join(
      raiz,
      "src/app/api/rh0034/classificar",
      rota,
      "route.ts"
    ),
    "utf8"
  );

  teste(`${rota}: contexto obtido da assinatura`, () => {

    assert.match(
      http,
      /contextoVerificado = vinculo\.contextoVerificado/
    );

  });

  teste(`${rota}: identidade revalidada`, () => {

    assert.match(
      fonte,
      /const contexto\s*=\s*validarContextoClassificacao/
    );

    assert.match(
      fonte,
      /validarSessao\(sessao\)/
    );

  });

  teste(`${rota}: SQL vinculado parametrizado`, () => {

    assert.match(
      fonte,
      new RegExp(
        "\\." + funcao +
        "\\([^)]*\\$" +
        quantidade +
        "::uuid"
      )
    );

    assert.match(
      fonte,
      new RegExp(
        argumento.replace(".", "\\.") +
        ",\\s*contexto\\.filialId"
      )
    );

  });

  teste(`${rota}: revalidacao antes do SQL`, () => {

    const revalidacao = fonte.lastIndexOf(
      "validarContextoClassificacao({"
    );

    const consulta = fonte.indexOf(
      "." + funcao + "("
    );

    assert.ok(revalidacao >= 0);

    assert.ok(consulta > revalidacao);

  });

}

assert.equal(total, 27);

console.log(
  `TOTAL DE TESTES DE CONTEXTO: ${total}`
);

console.log(
  "SEM CONEXAO REAL COM AUTH OU POSTGRESQL."
);
