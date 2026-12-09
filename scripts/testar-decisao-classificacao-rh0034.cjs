"use strict";

const assert = require("node:assert/strict");

const {
  proporClassificacao
} = require("./rh0034/decisao-classificacao-piloto.cjs");

let total = 0;

function testar(nome, executar) {
  executar();
  total++;
  console.log(`APROVADO [${total}]: ${nome}`);
}

const colaborador = {
  id: "colaborador-ficticio",
  funcao: "Motorista de Truck",
  cargo: "Motorista",
  categorizacao_status: "pendente"
};

const base = {
  colaborador,
  decisao: {
    tipo: "automatica",
    categoriaId: 6
  },
  competenciaInicio: "2027-01-01",
  motivo: "Classificacao conforme funcao homologada"
};

function rejeitar(alteracoes, mensagem) {
  assert.throws(
    () => proporClassificacao({
      ...base,
      ...alteracoes
    }),
    mensagem
  );
}

testar("Truck recebe categoria 6", () => {
  const r = proporClassificacao(base);
  assert.equal(r.categoriaId, 6);
  assert.equal(r.participaPrograma, true);
  assert.equal(r.categorizacaoStatus, "automatica");
});

testar("Toco recebe categoria 6", () => {
  const r = proporClassificacao({
    ...base,
    colaborador: {
      ...colaborador,
      funcao: "Motorista de Toco"
    }
  });
  assert.equal(r.categoriaId, 6);
});

testar("Bitruck recebe categoria 6", () => {
  const r = proporClassificacao({
    ...base,
    colaborador: {
      ...colaborador,
      funcao: "Motorista de Bitruck"
    }
  });
  assert.equal(r.categoriaId, 6);
});

testar("Operador de maquinas recebe categoria 8", () => {
  const r = proporClassificacao({
    ...base,
    colaborador: {
      ...colaborador,
      funcao: "Operador de Máquinas"
    },
    decisao: {
      tipo: "automatica",
      categoriaId: 8
    }
  });
  assert.equal(r.categoriaId, 8);
});

testar("Tratorista recebe categoria 8", () => {
  const r = proporClassificacao({
    ...base,
    colaborador: {
      ...colaborador,
      funcao: "Tratorista"
    },
    decisao: {
      tipo: "automatica",
      categoriaId: 8
    }
  });
  assert.equal(r.categoriaId, 8);
});

for (const funcao of [
  "Operador de Empilhadeira",
  "Manobrista",
  "Motorista Instrutor"
]) {

  testar(`Exclusao obrigatoria: ${funcao}`, () => {

    rejeitar({
      colaborador: {
        ...colaborador,
        funcao
      },
      decisao: {
        tipo: "manual",
        categoriaId: 6
      }
    }, /excluida/);

  });

}

testar("Motorista generico nao classificado automaticamente", () => {
  rejeitar({
    colaborador: {
      ...colaborador,
      funcao: "Motorista"
    }
  }, /automatica nao comprovada/);
});

testar("Motorista generico admite classificacao manual", () => {
  const r = proporClassificacao({
    ...base,
    colaborador: {
      ...colaborador,
      funcao: "Motorista"
    },
    decisao: {
      tipo: "manual",
      categoriaId: 1
    }
  });
  assert.equal(r.categoriaId, 1);
  assert.equal(r.categorizacaoStatus, "manual");
});

testar("Categoria prioritaria nao pode ser contrariada", () => {
  rejeitar({
    decisao: {
      tipo: "manual",
      categoriaId: 1
    }
  }, /contradiz/);
});

testar("Classificacao manual anterior protegida", () => {
  rejeitar({
    colaborador: {
      ...colaborador,
      categorizacao_status: "manual"
    }
  }, /substituida automaticamente/);
});

testar("Nao participante permanece sem categoria", () => {
  const r = proporClassificacao({
    ...base,
    colaborador: {
      ...colaborador,
      funcao: "Manobrista"
    },
    decisao: {
      tipo: "nao_participa",
      categoriaId: null
    }
  });
  assert.equal(r.participaPrograma, false);
  assert.equal(r.categoriaId, null);
});

testar("Nao participante com categoria rejeitado", () => {
  rejeitar({
    colaborador: {
      ...colaborador,
      funcao: "Manobrista"
    },
    decisao: {
      tipo: "nao_participa",
      categoriaId: 6
    }
  }, /nao pode possuir categoria/);
});

testar("Categoria inexistente rejeitada", () => {
  rejeitar({
    decisao: {
      tipo: "manual",
      categoriaId: 9
    }
  }, /Categoria invalida/);
});

testar("Categoria textual rejeitada", () => {
  rejeitar({
    decisao: {
      tipo: "manual",
      categoriaId: "6"
    }
  }, /Categoria invalida/);
});

for (const competenciaInicio of [
  "2026-12-01",
  "2028-01-01",
  "2027-13-01",
  "2027-01-15",
  ""
]) {

  testar(
    `Competencia invalida rejeitada: ${competenciaInicio}`,
    () => {
      rejeitar({
        competenciaInicio
      }, /Competencia invalida/);
    }
  );

}

testar("Justificativa obrigatoria", () => {
  rejeitar({
    motivo: ""
  }, /Justificativa/);
});

testar("Justificativa excessiva rejeitada", () => {
  rejeitar({
    motivo: "X".repeat(501)
  }, /Justificativa/);
});

testar("Estado cadastral adulterado rejeitado", () => {
  rejeitar({
    colaborador: {
      ...colaborador,
      categorizacao_status: "liberado"
    }
  }, /Estado cadastral invalido/);
});

testar("Tipo de decisao invalido rejeitado", () => {
  rejeitar({
    decisao: {
      tipo: "pendente",
      categoriaId: 6
    }
  }, /Tipo de classificacao invalido/);
});

testar("Proposta nao autoriza gravacao", () => {
  const r = proporClassificacao(base);

  assert.equal(r.gravacaoAutorizada, false);
  assert.equal(r.gravacaoExecutada, false);
  assert.equal(r.exigeValidacaoServidor, true);
  assert.equal(r.exigeAutorizacaoAdministrativa, true);
  assert.equal(r.exigeValidacaoHistorica, true);
});

testar("Cadastro original preservado", () => {
  const antes = JSON.stringify(colaborador);
  proporClassificacao(base);
  assert.equal(JSON.stringify(colaborador), antes);
});

assert.equal(total, 27);

console.log(`TOTAL DE TESTES APROVADOS: ${total}`);
console.log("SEM CONEXAO OU GRAVACAO NO BANCO.");
