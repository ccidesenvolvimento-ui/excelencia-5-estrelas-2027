"use strict";

const assert = require("node:assert/strict");

const {
  carregarNotasExistentes,
} = require("./importacoes/carregar-notas-existentes.cjs");

const {
  compararNotasExistentes,
} = require("./importacoes/comparar-notas-existentes.cjs");

const meses = Array.from(
  { length: 12 },
  (_, i) => `2027-${String(i + 1).padStart(2, "0")}-01`
);

const ids = Array.from(
  { length: 60 },
  (_, i) => `colab-${String(i + 1).padStart(3, "0")}`
);

const notas = [];

for (const id of ids) {
  for (const competencia of meses) {
    notas.push({
      id: `nota-${id}-${competencia}`,
      colaborador_id: id,
      competencia,
      estrela: "produtividade",
      nota: "85.00",
      fonte_dirigibilidade: null,
    });
  }
}

const ajustes = [{
  id: 1,
  nota_mensal_id: notas.find(
    n =>
      n.colaborador_id === ids[0] &&
      n.competencia === meses[0]
  ).id,
}];

const registros = ids.map(colaboradorId => ({
  colaboradorId,
  competencia: meses[0],
  nota: 85,
  fonteDirigibilidade: null,
}));

function clienteFicticio(opcoes = {}) {
  const consultas = [];

  return {
    consultas,
    from(tabela) {
      if (!["notas_mensais", "ajustes_notas"].includes(tabela)) {
        throw new Error("Tabela inesperada: " + tabela);
      }

      let coluna = null;
      let valores = [];
      let filtro = null;
      let ordenarPor = null;

      const consulta = {
        select(campos, opcoesSelect) {
          assert.equal(opcoesSelect.count, "exact");
          assert.equal(typeof campos, "string");
          return consulta;
        },
        in(c, v) {
          coluna = c;
          valores = v;
          assert.ok(Array.isArray(v));
          assert.ok(v.length > 0 && v.length <= 100);
          return consulta;
        },
        eq(c, v) {
          filtro = { coluna: c, valor: v };
          return consulta;
        },
        order(c, opcoesOrdem) {
          assert.equal(opcoesOrdem.ascending, true);
          ordenarPor = c;
          return consulta;
        },
        async range(inicio, fim) {
          assert.equal(ordenarPor, "id");

          consultas.push({
            tabela,
            coluna,
            inicio,
            fim,
          });

          let dados =
            tabela === "notas_mensais" ? notas : ajustes;

          dados = dados.filter(item =>
            valores.includes(item[coluna])
          );

          if (filtro) {
            dados = dados.filter(
              item => item[filtro.coluna] === filtro.valor
            );
          }

          dados = [...dados].sort((a, b) => {
            if (tabela === "ajustes_notas") {
              const x = BigInt(a.id);
              const y = BigInt(b.id);
              return x < y ? -1 : x > y ? 1 : 0;
            }
            return a.id.localeCompare(b.id);
          });

          if (opcoes.erro && tabela === opcoes.erro) {
            return {
              data: null,
              count: null,
              error: { message: "falha simulada" },
            };
          }

          return {
            data: dados.slice(inicio, fim + 1),
            count: opcoes.contagemErrada
              ? dados.length + 1
              : dados.length,
            error: null,
          };
        },
      };

      return consulta;
    },
  };
}

async function executar() {
  assert.equal(notas.length, 720);

  const cliente = clienteFicticio();

  const resultado = await carregarNotasExistentes(
    cliente,
    "produtividade",
    registros
  );

  assert.equal(resultado.notas.length, 60);
  assert.equal(resultado.ajustes.length, 1);
  assert.equal(resultado.somenteLeitura, true);
  assert.equal(resultado.coberturaGlobalVerificada, false);

  const paginasNotas = cliente.consultas.filter(
    c => c.tabela === "notas_mensais"
  );

  assert.ok(
    paginasNotas.length >= 2,
    "Consulta precisa percorrer mais de uma página."
  );

  assert.ok(
    cliente.consultas.some(
      c => c.tabela === "ajustes_notas"
    )
  );

  const comparacao = compararNotasExistentes(
    "produtividade",
    registros,
    resultado.notas,
    resultado.ajustes
  );

  assert.equal(comparacao.total, 60);
  assert.equal(comparacao.inalteradas, 59);
  assert.equal(comparacao.protegidasPorAjuste, 1);
  assert.equal(comparacao.conflitos, 1);
  assert.equal(comparacao.novasPotenciais, 0);
  assert.equal(comparacao.podeGravar, false);
  assert.equal(comparacao.gravacaoExecutada, false);

  // Multiplos ajustes em uma mesma nota sao permitidos.
  // Confirma paginacao por BIGINT acima de 500 registros.
  const ajusteOriginal = ajustes[0];

  for (let id = 2; id <= 551; id++) {
    ajustes.push({
      id: String(id),
      nota_mensal_id: ajusteOriginal.nota_mensal_id,
    });
  }

  const clienteMuitosAjustes = clienteFicticio();

  const resultadoMuitosAjustes =
    await carregarNotasExistentes(
      clienteMuitosAjustes,
      "produtividade",
      registros
    );

  assert.equal(resultadoMuitosAjustes.ajustes.length, 551);

  assert.ok(
    clienteMuitosAjustes.consultas.filter(
      c => c.tabela === "ajustes_notas"
    ).length >= 2
  );

  ajustes.splice(1);

  console.log(
    "APROVADO: 551 ajustes paginados em ordem numerica."
  );

  await assert.rejects(
    carregarNotasExistentes(
      clienteFicticio({ erro: "notas_mensais" }),
      "produtividade",
      registros
    )
  );

  await assert.rejects(
    carregarNotasExistentes(
      clienteFicticio({ contagemErrada: true }),
      "produtividade",
      registros
    )
  );

  await assert.rejects(
    carregarNotasExistentes(
      clienteFicticio({ erro: "ajustes_notas" }),
      "produtividade",
      registros
    )
  );

  console.log("APROVADO: 720 notas simuladas.");
  console.log("APROVADO: consulta paginada.");
  console.log("APROVADO: filtro por competencia.");
  console.log("APROVADO: ajustes administrativos encontrados.");
  console.log("APROVADO: nota ajustada bloqueada.");
  console.log("APROVADO: falhas de consulta bloqueadas.");
  console.log("APROVADO: contagem inconsistente bloqueada.");
  console.log("SEM CONEXAO COM BANCO CORPORATIVO.");
}

executar().catch(erro => {
  console.error(erro);
  process.exitCode = 1;
});
