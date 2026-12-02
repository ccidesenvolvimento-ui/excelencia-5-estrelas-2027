"use strict";

const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");

const {
  orquestrarPreparacaoConfirmacaoNotas,
} = require(
  "./importacoes/orquestrar-preparacao-confirmacao-notas.cjs"
);

const {
  criarVinculoPreparacaoNotas,
} = require(
  "./importacoes/vincular-preparacao-notas.cjs"
);

const {
  revalidarReenvioNotas,
} = require(
  "./importacoes/revalidar-reenvio-notas.cjs"
);

const MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const USUARIO =
  "79000000-0000-4000-8000-000000000001";
const OUTRO =
  "79000000-0000-4000-8000-000000000002";
const EMPRESA =
  "79000000-0000-4000-8000-000000000010";
const FILIAL =
  "79000000-0000-4000-8000-000000000011";
const PESSOA =
  "79000000-0000-4000-8000-000000000021";

const CHAVE = Buffer.alloc(32, 0x51);

const CATEGORIAS = [
  "Florestal",
  "Sucro",
  "Mineração",
  "Bebidas",
  "Rodoviário – Cavalo Mecânico",
  "Motoristas de Truck/Toco",
  "E-commerce",
  "Operadores de Máquinas e Tratores",
];

async function criarXlsx(nota = 85.29) {
  const livro = new ExcelJS.Workbook();
  const aba = livro.addWorksheet("Modelo");

  aba.addRow(["PRODUTIVIDADE"]);
  aba.addRow([
    "MÊS|DATA",
    "SEGMENTO",
    "FILIAL",
    "NOME",
    "MATRÍCULA",
    "NOTA",
  ]);
  aba.addRow([
    "01/2027",
    "Florestal",
    "001",
    "PESSOA FICTICIA",
    "0001",
    nota,
  ]);

  return Buffer.from(await livro.xlsx.writeBuffer());
}

function clienteFicticio({
  notaExistente = false,
  semHistorico = false,
} = {}) {
  const estado = {
    rpc: 0,
    escritas: 0,
    leituras: 0,
  };

  const tabelas = {
    empresas: [{
      id: EMPRESA,
      codigo: "01",
      nome: "EMPRESA FICTICIA",
    }],
    filiais: [{
      id: FILIAL,
      empresa_id: EMPRESA,
      codigo: "001",
      nome: "FILIAL FICTICIA",
      ativa: true,
    }],
    colaboradores: [{
      id: PESSOA,
      empresa_id: EMPRESA,
      filial_id: FILIAL,
      matricula: "0001",
      nome: "PESSOA FICTICIA",
      categoria_id: 2,
      participa_programa: true,
    }],
    categorias: CATEGORIAS.map((nome, i) => ({
      id: i + 1,
      nome,
    })),
    historico_categorias: semHistorico ? [] : [{
      id: "79000000-0000-4000-8000-000000000040",
      colaborador_id: PESSOA,
      categoria_id: 1,
      origem: "manual",
      competencia_inicio: "2027-01-01",
      competencia_fim: null,
    }],
    notas_mensais: notaExistente ? [{
      id: "79000000-0000-4000-8000-000000000030",
      colaborador_id: PESSOA,
      competencia: "2027-01-01",
      estrela: "produtividade",
      nota: "85.29",
      fonte_dirigibilidade: null,
    }] : [],
    ajustes_notas: [],
  };

  const cliente = {
    estado,

    async rpc() {
      estado.rpc++;
      throw new Error("RPC proibida.");
    },

    from(tabela) {
      if (!Object.hasOwn(tabelas, tabela)) {
        throw new Error("Tabela nao permitida.");
      }

      const filtros = [];
      let ordenacao = "";
      let contar = false;

      function linhas() {
        estado.leituras++;
        let dados = [...tabelas[tabela]];

        for (const [coluna, valor] of filtros) {
          dados = dados.filter(item =>
            Array.isArray(valor)
              ? valor.includes(item[coluna])
              : item[coluna] === valor
          );
        }

        if (ordenacao) {
          dados.sort((a, b) =>
            String(a[ordenacao]).localeCompare(
              String(b[ordenacao])
            )
          );
        }

        return dados;
      }

      const query = {
        select(_campos, opcoes) {
          contar = opcoes?.count === "exact";
          return query;
        },

        in(coluna, valores) {
          filtros.push([coluna, valores]);
          return query;
        },

        eq(coluna, valor) {
          filtros.push([coluna, valor]);
          return query;
        },

        order(coluna) {
          ordenacao = coluna;
          return query;
        },

        async range(inicio, fim) {
          const dados = linhas();
          return {
            data: dados.slice(inicio, fim + 1),
            count: contar ? dados.length : null,
            error: null,
          };
        },

        insert() {
          estado.escritas++;
          throw new Error("INSERT proibido.");
        },

        update() {
          estado.escritas++;
          throw new Error("UPDATE proibido.");
        },

        then(resolve, reject) {
          return Promise.resolve({
            data: linhas(),
            error: null,
          }).then(resolve, reject);
        },
      };

      return query;
    },
  };

  return cliente;
}

async function preparar(buffer, cliente) {
  return orquestrarPreparacaoConfirmacaoNotas({
    cliente,
    filiaisAutorizadas: [FILIAL],
    tipo: "produtividade",
    buffer,
    arquivoNome: "produtividade.xlsx",
    contentType: MIME,
  });
}

function confirmarSemEscritas(cliente) {
  assert.equal(cliente.estado.rpc, 0);
  assert.equal(cliente.estado.escritas, 0);
}

async function executar() {
  const original = await criarXlsx();
  const clienteInicial = clienteFicticio();

  const loteInicial = await preparar(
    original,
    clienteInicial
  );

  assert.equal(loteInicial.quantidade, 1);
  assert.equal(loteInicial.registros[0].nota, 85.29);
  assert.equal(
    loteInicial.registros[0].colaboradorId,
    PESSOA
  );
  assert.equal(loteInicial.podeGravar, false);

  confirmarSemEscritas(clienteInicial);

  console.log(
    "APROVADO: XLSX real preparado com dados ficticios."
  );

  const vinculo = criarVinculoPreparacaoNotas({
    usuarioId: USUARIO,
    buffer: original,
    lote: loteInicial,
    chave: CHAVE,
  });

  // O teste representa um vinculo que o servidor
  // preservou de forma confiavel.
  // A persistencia real ainda nao foi implementada.
  const vinculoConfiavel = structuredClone(vinculo);

  let reconstrucoes = 0;
  const clienteReenvio = clienteFicticio();

  const reconstruir = async ({
    tipo,
    arquivoNome,
    buffer,
  }) => {
    assert.equal(tipo, "produtividade");
    assert.equal(arquivoNome, "produtividade.xlsx");

    reconstrucoes++;

    return preparar(buffer, clienteReenvio);
  };

  const resultado = await revalidarReenvioNotas({
    usuarioId: USUARIO,
    buffer: Buffer.from(original),
    vinculoConfiavel,
    chave: CHAVE,
    reconstruir,
  });

  assert.equal(reconstrucoes, 1);
  assert.equal(
    resultado.integridadeLocalVerificada,
    true
  );
  assert.equal(
    resultado.necessitaRevalidacaoTransacional,
    true
  );
  assert.equal(resultado.quantidade, 1);
  assert.equal(resultado.podeGravar, false);
  assert.equal(resultado.gravacaoExecutada, false);
  assert.equal(resultado.registros, undefined);
  assert.equal(resultado.assinatura, undefined);

  confirmarSemEscritas(clienteReenvio);

  console.log(
    "APROVADO: XLSX reenviado reconstruido e vinculado."
  );

  const modificado = await criarXlsx(99);
  const antes = reconstrucoes;

  await assert.rejects(
    () => revalidarReenvioNotas({
      usuarioId: USUARIO,
      buffer: modificado,
      vinculoConfiavel,
      chave: CHAVE,
      reconstruir,
    })
  );

  assert.equal(reconstrucoes, antes);

  console.log(
    "APROVADO: XLSX modificado bloqueado antes da reconstrucao."
  );

  await assert.rejects(
    () => revalidarReenvioNotas({
      usuarioId: OUTRO,
      buffer: original,
      vinculoConfiavel,
      chave: CHAVE,
      reconstruir,
    })
  );

  console.log("APROVADO: outro usuario bloqueado.");

  await assert.rejects(
    () => revalidarReenvioNotas({
      usuarioId: USUARIO,
      buffer: original,
      vinculoConfiavel,
      chave: Buffer.alloc(32, 0x52),
      reconstruir,
    })
  );

  console.log("APROVADO: chave incorreta bloqueada.");

  const clienteConflito = clienteFicticio({
    notaExistente: true,
  });

  await assert.rejects(
    () => revalidarReenvioNotas({
      usuarioId: USUARIO,
      buffer: original,
      vinculoConfiavel,
      chave: CHAVE,
      reconstruir: ({ buffer }) =>
        preparar(buffer, clienteConflito),
    })
  );

  confirmarSemEscritas(clienteConflito);

  console.log(
    "APROVADO: nota existente bloqueia revalidacao."
  );

  const clienteHistorico = clienteFicticio({
    semHistorico: true,
  });

  await assert.rejects(
    () => revalidarReenvioNotas({
      usuarioId: USUARIO,
      buffer: original,
      vinculoConfiavel,
      chave: CHAVE,
      reconstruir: ({ buffer }) =>
        preparar(buffer, clienteHistorico),
    })
  );

  confirmarSemEscritas(clienteHistorico);

  console.log(
    "APROVADO: historico ausente bloqueia revalidacao."
  );

  confirmarSemEscritas(clienteInicial);
  confirmarSemEscritas(clienteReenvio);

  console.log("TESTES XLSX REAIS APROVADOS.");
  console.log("NENHUMA RPC EXECUTADA.");
  console.log("NENHUMA GRAVACAO EXECUTADA.");
}

executar().catch(erro => {
  console.error("FALHA REENVIO XLSX:", erro);
  process.exitCode = 1;
});
