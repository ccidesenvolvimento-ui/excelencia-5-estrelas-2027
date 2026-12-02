"use strict";

const assert = require("node:assert/strict");

const {
  carregarHistoricoCategorias,
} = require(
  "./importacoes/carregar-historico-categorias.cjs"
);

const pessoa = "pessoa-ficticia-001";

const historicos = Array.from({ length: 510 }, (_, i) => ({
  id: `historico-${String(i + 1).padStart(5, "0")}`,
  colaborador_id: pessoa,
  categoria_id: 1,
  origem: "manual",
  competencia_inicio: "2027-01-01",
  competencia_fim: null,
}));

// O volume serve exclusivamente ao teste da paginacao.
// Os periodos nao sao usados para testar coerencia historica.
function clienteFicticio(opcoes = {}) {
  const paginas = [];

  return {
    paginas,
    from(tabela) {
      assert.equal(tabela, "historico_categorias");

      let ids = [];
      let ordenacao = "";
      let contagem = false;

      const consulta = {
        select(colunas, opcoesSelect) {
          assert.ok(colunas.includes("competencia_inicio"));
          contagem = opcoesSelect?.count === "exact";
          return consulta;
        },
        in(coluna, valores) {
          assert.equal(coluna, "colaborador_id");
          assert.ok(valores.length <= 100);
          ids = valores;
          return consulta;
        },
        order(coluna, opcoesOrdem) {
          assert.equal(opcoesOrdem.ascending, true);
          ordenacao = coluna;
          return consulta;
        },
        async range(inicio, fim) {
          assert.equal(ordenacao, "id");
          assert.equal(contagem, true);

          paginas.push([inicio, fim]);

          const dados = historicos.filter(
            h => ids.includes(h.colaborador_id)
          );

          if (opcoes.erro) {
            return {
              data: null,
              count: null,
              error: { message: "Falha ficticia." },
            };
          }

          return {
            data: dados.slice(inicio, fim + 1),
            count: opcoes.contagemIncorreta &&
              inicio > 0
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
  const cliente = clienteFicticio();

  const resultado = await carregarHistoricoCategorias(
    cliente,
    [pessoa]
  );

  assert.equal(resultado.total, 510);
  assert.equal(resultado.registros.length, 510);
  assert.equal(cliente.paginas.length, 2);
  assert.equal(resultado.paginasCompletas, true);
  assert.equal(resultado.coberturaGlobalVerificada, false);
  assert.equal(resultado.somenteLeitura, true);
  assert.equal(resultado.gravacaoExecutada, false);

  const vazio = await carregarHistoricoCategorias(
    clienteFicticio(),
    ["outra-pessoa-ficticia"]
  );

  assert.equal(vazio.total, 0);

  await assert.rejects(
    carregarHistoricoCategorias(
      clienteFicticio({ erro: true }),
      [pessoa]
    )
  );

  await assert.rejects(
    carregarHistoricoCategorias(
      clienteFicticio({ contagemIncorreta: true }),
      [pessoa]
    )
  );

  await assert.rejects(
    carregarHistoricoCategorias(
      clienteFicticio(),
      [pessoa, pessoa]
    ),
    /duplicados/
  );

  console.log("APROVADO: 510 registros paginados.");
  console.log("APROVADO: consulta restrita aos colaboradores.");
  console.log("APROVADO: historico vazio identificado.");
  console.log("APROVADO: falha de consulta bloqueada.");
  console.log("APROVADO: contagem inconsistente bloqueada.");
  console.log("APROVADO: escopo duplicado rejeitado.");
  console.log("NENHUM BANCO CORPORATIVO ACESSADO.");
}

executar().catch(erro => {
  console.error(erro);
  process.exitCode = 1;
});
