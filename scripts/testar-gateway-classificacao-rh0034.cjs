"use strict";

const assert = require("node:assert/strict");

const {
  prepararClassificacao: preparar,
  validarSessao,
  validarResultado
} = require(
  "./rh0034/gateway-classificacao-piloto.cjs"
);

let total = 0;

function testar(nome, executar) {
  executar();
  total++;
  console.log(`APROVADO [${total}]: ${nome}`);
}

const id =
  "84000000-0000-4000-8000-000000000001";

const base = {
  colaboradorId: id,
  decisao: {
    tipo: "automatica",
    categoriaId: 6
  },
  motivo: "Regra homologada de Truck"
};

testar("Classificacao automatica valida", () => {
  assert.equal(preparar(base).categoriaId, 6);
});

testar("Classificacao manual valida", () => {
  assert.equal(
    preparar({
      ...base,
      decisao: {
        tipo: "manual",
        categoriaId: 5
      }
    }).tipo,
    "manual"
  );
});

testar("Nao participante valido", () => {
  assert.equal(
    preparar({
      ...base,
      decisao: {
        tipo: "nao_participa",
        categoriaId: null
      }
    }).categoriaId,
    null
  );
});

testar("Identidade enviada pelo navegador recusada", () => {
  assert.throws(() =>
    preparar({
      ...base,
      usuarioId: id
    })
  );
});

testar("Flag de gravacao recusada", () => {
  assert.throws(() =>
    preparar({
      ...base,
      gravacaoAutorizada: true
    })
  );
});

testar("Competencia externa recusada", () => {
  assert.throws(() =>
    preparar({
      ...base,
      competenciaInicio: "2027-02-01"
    })
  );
});

testar("Identificador invalido recusado", () => {
  assert.throws(() =>
    preparar({
      ...base,
      colaboradorId: "invalido"
    })
  );
});

testar("Categoria textual recusada", () => {
  assert.throws(() =>
    preparar({
      ...base,
      decisao: {
        tipo: "automatica",
        categoriaId: "6"
      }
    })
  );
});

testar("Categoria inexistente recusada", () => {
  assert.throws(() =>
    preparar({
      ...base,
      decisao: {
        tipo: "manual",
        categoriaId: 9
      }
    })
  );
});

testar("Nao participante com categoria recusado", () => {
  assert.throws(() =>
    preparar({
      ...base,
      decisao: {
        tipo: "nao_participa",
        categoriaId: 6
      }
    })
  );
});

testar("Justificativa insuficiente recusada", () => {
  assert.throws(() =>
    preparar({
      ...base,
      motivo: "Teste"
    })
  );
});

testar("Sessao ausente recusada", () => {
  assert.throws(() => validarSessao(null));
});

const sessao = {
  usuarioId: id,
  authUsuarioId: id,
  sessaoId: id,
  expiraEm: Date.now() + 60000
};

testar("Contrato de sessao valida", () => {
  assert.equal(validarSessao(sessao), id);
});

testar("Sessao expirada recusada", () => {
  assert.throws(() =>
    validarSessao({
      ...sessao,
      expiraEm: Date.now() - 1000
    })
  );
});

const parametros = preparar(base);

const resultado = {
  colaboradorId: id,
  historicoId: id,
  categoriaId: 6,
  status: "automatica",
  gravacaoTransacionalExecutada: true
};

testar("Resposta transacional consistente", () => {
  validarResultado(resultado, parametros);
});

testar("Categoria divergente na resposta recusada", () => {
  assert.throws(() =>
    validarResultado({
      ...resultado,
      categoriaId: 8
    }, parametros)
  );
});

testar("Colaborador divergente na resposta recusado", () => {
  assert.throws(() =>
    validarResultado({
      ...resultado,
      colaboradorId:
        "84000000-0000-4000-8000-000000000002"
    }, parametros)
  );
});

testar("Resposta sem gravacao transacional recusada", () => {
  assert.throws(() =>
    validarResultado({
      ...resultado,
      gravacaoTransacionalExecutada: false
    }, parametros)
  );
});

assert.equal(total, 18);

console.log(`TOTAL DE TESTES APROVADOS: ${total}`);
console.log("SEM CONEXAO COM AUTH OU BANCO.");
