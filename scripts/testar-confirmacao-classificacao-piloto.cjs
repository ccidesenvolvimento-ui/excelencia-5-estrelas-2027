"use strict";

const assert =
  require("node:assert/strict");

const fs =
  require("node:fs");

const path =
  require("node:path");

const {
  prepararClassificacao,
  validarSessao,
  validarResultado,
  confirmarClassificacaoInicialPiloto
} = require(
  "./rh0034/confirmacao-classificacao-piloto.cjs"
);

const id =
  "84000000-0000-4000-8000-000000000099";

const historico =
  "84000000-0000-4000-8000-000000000098";

const entrada = {
  colaboradorId: id,
  decisao: {
    tipo: "automatica",
    categoriaId: 6
  },
  motivo: "Validacao do gateway persistente"
};

async function executar() {

  const parametros =
    prepararClassificacao(entrada);

  assert.equal(
    parametros.colaboradorId,
    id
  );

  assert.equal(parametros.tipo, "automatica");

  assert.equal(parametros.categoriaId, 6);

  console.log(
    "APROVADO [1]: parametros validados."
  );

  assert.throws(() =>
    prepararClassificacao({
      ...entrada,
      gravacaoAutorizada: true
    })
  );

  console.log(
    "APROVADO [2]: autorizacao externa recusada."
  );

  await assert.rejects(
    confirmarClassificacaoInicialPiloto({
      accessToken: "token-ficticio",
      entrada: { ...entrada, operacaoId: historico },
      env: {}
    }),
    /Persistencia de classificacao nao autorizada/
  );

  console.log(
    "APROVADO [3]: persistencia bloqueada por padrao."
  );

  await assert.rejects(
    confirmarClassificacaoInicialPiloto({
      accessToken: "token-ficticio",
      entrada: { ...entrada, operacaoId: historico },
      env: {
        EXCELENCIA_RH0034_CLASSIFICACAO_PERSISTENCIA_LAB:
          "false"
      }
    }),
    /Persistencia de classificacao nao autorizada/
  );

  console.log(
    "APROVADO [4]: flag desabilitada bloqueia escrita."
  );

  await assert.rejects(
    confirmarClassificacaoInicialPiloto({
      accessToken: "",
      entrada: { ...entrada, operacaoId: historico },
      env: {
        EXCELENCIA_RH0034_CLASSIFICACAO_PERSISTENCIA_LAB:
          "true"
      }
    }),
    /Autenticacao obrigatoria/
  );

  console.log(
    "APROVADO [5]: autenticacao obrigatoria."
  );

  assert.throws(() =>
    validarSessao({
      usuarioId: id,
      authUsuarioId: id,
      sessaoId: historico,
      expiraEm: Date.now() - 1000
    })
  );

  console.log(
    "APROVADO [6]: sessao expirada recusada."
  );

  const resultado = {
    colaboradorId: id,
    historicoId: historico,
    categoriaId: 6,
    status: "automatica",
    gravacaoTransacionalExecutada: true
  };

  assert.doesNotThrow(() =>
    validarResultado(resultado, parametros)
  );

  console.log(
    "APROVADO [7]: resultado consistente aceito."
  );

  assert.throws(() =>
    validarResultado({
      ...resultado,
      categoriaId: 5
    }, parametros)
  );

  console.log(
    "APROVADO [8]: categoria divergente recusada."
  );

  assert.throws(() =>
    validarResultado({
      ...resultado,
      historicoId: null
    }, parametros)
  );

  console.log(
    "APROVADO [9]: historico ausente recusado."
  );

  assert.throws(() =>
    validarResultado({
      ...resultado,
      gravacaoTransacionalExecutada: false
    }, parametros)
  );

  console.log(
    "APROVADO [10]: resultado sem escrita recusado."
  );

  const codigo = fs.readFileSync(
    path.join(
      __dirname,
      "rh0034",
      "confirmacao-classificacao-piloto.cjs"
    ),
    "utf8"
  );

  assert.ok(
    codigo.includes(
      'cliente.query("COMMIT")'
    )
  );

  assert.ok(
    codigo.includes(
      "if (transacao && !commitIniciado)"
    )
  );

  assert.ok(
    codigo.includes(
      "falha.resultadoDesconhecido"
    )
  );

  assert.ok(
    codigo.includes(
      "falha.reenvioAutomaticoPermitido"
    )
  );

  assert.ok(
    codigo.includes(
      "falha.referenciaConciliacao"
    )
  );

  assert.ok(
    codigo.indexOf("commitIniciado = true;") <
      codigo.indexOf('cliente.query("COMMIT")')
  );

  console.log(
    "APROVADO [11]: contrato estrutural de COMMIT."
  );

  const original = fs.readFileSync(
    path.join(
      __dirname,
      "rh0034",
      "gateway-classificacao-piloto.cjs"
    ),
    "utf8"
  );

  assert.ok(
    original.includes(
      'cliente.query("ROLLBACK")'
    )
  );

  assert.ok(
    !original.includes(
      'cliente.query("COMMIT")'
    )
  );

  console.log(
    "APROVADO [12]: homologacao original sem COMMIT."
  );

  console.log(
    "TOTAL DE VALIDACOES: 12"
  );

}

executar().catch(erro => {

  console.error(
    "FALHA:",
    erro.name,
    erro.message
  );

  process.exitCode = 1;

});
