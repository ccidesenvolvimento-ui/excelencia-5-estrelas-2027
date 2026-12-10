"use strict";

const assert = require("node:assert/strict");

const {
  calcularFechamentoSeguranca
} = require(
  "./importacoes/calcular-fechamento-seguranca.cjs"
);

const {
  criarClienteLeituraPiloto
} = require(
  "./importacoes/cliente-leitura-piloto.cjs"
);

const empresaId =
  "85000000-0000-4000-8000-000000000010";

const filialId =
  "85000000-0000-4000-8000-000000000011";

const competencia = "2027-01-01";

const A =
  "85000000-0000-4000-8000-000000000021";

const B =
  "85000000-0000-4000-8000-000000000022";

const C =
  "85000000-0000-4000-8000-000000000023";

const participantes = [A, B, C].map(
  colaboradorId => ({ colaboradorId })
);

const base = {

  empresaId,
  filialId,
  competencia,
  participantes

};

let total = 0;

function teste(nome, executar) {

  executar();

  total++;

  console.log("APROVADO:", nome);

}

function fonte(tipo, ids = []) {

  return {

    tipo,
    empresaId,
    filialId,
    competencia,

    fechada: true,

    importacaoId:
      tipo === "acidentes"
        ? "85000000-0000-4000-8000-000000000031"
        : "85000000-0000-4000-8000-000000000032",

    sha256:
      (tipo === "acidentes" ? "a" : "b")
        .repeat(64),

    registros: ids.map(
      colaboradorId => ({

        colaboradorId,
        empresaId,
        filialId,
        competencia,

        tipo: tipo === "acidentes"
          ? "acidente"
          : "advertencia",

        descricao: "Ocorrência fictícia"

      })
    )

  };

}

function calcular(fontes, alterar = {}) {

  return calcularFechamentoSeguranca({

    ...base,
    fontes,
    ...alterar

  });

}

function notas(r) {

  assert.equal(r.gravacaoExecutada, false);
  assert.equal(r.podeGravar, false);

  return r.notas.map(n => n.nota);

}

async function executar() {

  teste("Sem fontes permanece pendente", () => {

    const r = calcular([]);

    assert.equal(r.estado, "pendente");
    assert.deepEqual(notas(r), []);

  });

  teste("Somente acidentes não gera notas", () => {

    assert.deepEqual(
      notas(calcular([fonte("acidentes")])),
      []
    );

  });

  teste("Somente advertências não gera notas", () => {

    assert.deepEqual(
      notas(calcular([fonte("advertencias")])),
      []
    );

  });

  teste("Duas fontes vazias fechadas geram 100", () => {

    assert.deepEqual(

      notas(calcular([
        fonte("acidentes"),
        fonte("advertencias")
      ])),

      [100, 100, 100]

    );

  });

  teste("Acidente determina nota zero", () => {

    assert.deepEqual(

      notas(calcular([
        fonte("acidentes", [A]),
        fonte("advertencias")
      ])),

      [0, 100, 100]

    );

  });

  teste("Advertência determina nota zero", () => {

    assert.deepEqual(

      notas(calcular([
        fonte("acidentes"),
        fonte("advertencias", [B])
      ])),

      [100, 0, 100]

    );

  });

  teste("Ocorrências nas duas fontes preservam zero", () => {

    assert.deepEqual(

      notas(calcular([
        fonte("acidentes", [A, C]),
        fonte("advertencias", [A, B])
      ])),

      [0, 0, 0]

    );

  });

  teste("Fonte repetida bloqueada", () => {

    assert.throws(() => calcular([
      fonte("acidentes"),
      fonte("acidentes")
    ]));

  });

  teste("Fonte não encerrada bloqueada", () => {

    assert.throws(() => calcular([{

      ...fonte("acidentes"),
      fechada: false

    }]));

  });

  teste("Competência divergente bloqueada", () => {

    assert.throws(() => calcular([{

      ...fonte("acidentes"),
      competencia: "2027-02-01"

    }]));

  });

  teste("Empresa divergente bloqueada", () => {

    assert.throws(() => calcular([{

      ...fonte("acidentes"),
      empresaId: filialId

    }]));

  });

  teste("Filial divergente bloqueada", () => {

    assert.throws(() => calcular([{

      ...fonte("advertencias"),
      filialId: empresaId

    }]));

  });

  teste("Colaborador fora do escopo bloqueado", () => {

    assert.throws(() => calcular([
      fonte("advertencias", [empresaId])
    ]));

  });

  teste("Participante duplicado bloqueado", () => {

    assert.throws(() => calcular([], {

      participantes: [
        ...participantes,
        participantes[0]
      ]

    }));

  });

  teste("Importação reaproveitada bloqueada", () => {

    assert.throws(() => calcular([

      fonte("acidentes"),

      {

        ...fonte("advertencias"),

        importacaoId:
          fonte("acidentes").importacaoId

      }

    ]));

  });

  teste("Hash inválido bloqueado", () => {

    assert.throws(() => calcular([{

      ...fonte("acidentes"),
      sha256: "invalido"

    }]));

  });

  teste("Ocorrência adulterada bloqueada", () => {

    const f = fonte("acidentes", [A]);

    f.registros[0].tipo = "advertencia";

    assert.throws(
      () => calcular([f])
    );

  });

  teste("Nenhuma gravação autorizada pelo cálculo", () => {

    const r = calcular([

      fonte("acidentes", [A]),
      fonte("advertencias")

    ]);

    assert.equal(r.podeGravar, false);
    assert.equal(r.gravacaoExecutada, false);
    assert.equal(r.totalPenalizados, 1);

  });

  const consultas = [];

  const cliente = criarClienteLeituraPiloto({

    async query(sql, parametros) {

      consultas.push({ sql, parametros });

      return {

        rows: [{ autorizado: false }]

      };

    }

  });

  for (const tipo of [
    "acidentes",
    "advertencias"
  ]) {

    const r = await cliente.rpc(
      "pode_importar_tipo",
      { p_tipo: tipo }
    );

    assert.equal(r.data, false);

    total++;

    console.log(
      "APROVADO: autorização " + tipo +
      " delegada ao PostgreSQL"
    );

  }

  assert.equal(consultas.length, 2);

  for (const q of consultas) {

    assert.equal(

      q.sql,

      "SELECT public.pode_importar_tipo($1::text) AS autorizado"

    );

  }

  await assert.rejects(
    () => cliente.rpc(

      "pode_importar_tipo",

      { p_tipo: "seguranca" }

    )
  );

  assert.equal(consultas.length, 2);

  total++;

  console.log(
    "APROVADO: importação direta de Segurança permanece bloqueada"
  );

  assert.equal(total, 21);

  console.log();
  console.log("21/21 testes aprovados");

  console.log(
    "=== CONTRATO DE FECHAMENTO APROVADO ==="
  );

}

executar().catch(erro => {

  console.error(erro);

  process.exitCode = 1;

});
