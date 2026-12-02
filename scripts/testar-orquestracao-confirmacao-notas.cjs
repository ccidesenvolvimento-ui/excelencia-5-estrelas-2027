"use strict";

const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");

const {
  orquestrarPreparacaoConfirmacaoNotas,
} = require(
  "./importacoes/orquestrar-preparacao-confirmacao-notas.cjs"
);

const MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const EMPRESA =
  "79000000-0000-4000-8000-000000000010";
const FILIAL =
  "79000000-0000-4000-8000-000000000011";
const PESSOA =
  "79000000-0000-4000-8000-000000000021";
const NOTA =
  "79000000-0000-4000-8000-000000000030";

const nomes = [
  "Florestal",
  "Sucro",
  "Mineração",
  "Bebidas",
  "Rodoviário – Cavalo Mecânico",
  "Motoristas de Truck/Toco",
  "E-commerce",
  "Operadores de Máquinas e Tratores",
];

async function criarXlsx() {
  const livro = new ExcelJS.Workbook();
  const aba = livro.addWorksheet("Modelo");

  aba.addRow(["PRODUTIVIDADE"]);
  aba.addRow([
    "MÊS|DATA", "SEGMENTO", "FILIAL",
    "NOME", "MATRÍCULA", "NOTA",
  ]);

  aba.addRow([
    "01/2027", "Florestal", "001",
    "PESSOA FICTICIA", "0001", 85.29,
  ]);

  return Buffer.from(await livro.xlsx.writeBuffer());
}

function clienteFicticio({
  notaExistente = false,
  semHistorico = false,
  participa = true,
  filialVisivel = true,
} = {}) {
  let rpcChamadas = 0;
  let escritas = 0;

  const tabelas = {
    empresas: [{
      id: EMPRESA, codigo: "01",
      nome: "EMPRESA FICTICIA",
    }],
    filiais: filialVisivel ? [{
      id: FILIAL, empresa_id: EMPRESA,
      codigo: "001", nome: "FILIAL FICTICIA",
      ativa: true,
    }] : [],
    colaboradores: [{
      id: PESSOA,
      empresa_id: EMPRESA,
      filial_id: FILIAL,
      matricula: "0001",
      nome: "PESSOA FICTICIA",
      categoria_id: 2,
      participa_programa: participa,
    }],
    categorias: nomes.map((nome, i) => ({
      id: i + 1, nome,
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
      id: NOTA,
      colaborador_id: PESSOA,
      competencia: "2027-01-01",
      estrela: "produtividade",
      nota: "85.29",
      fonte_dirigibilidade: null,
    }] : [],
    ajustes_notas: [],
  };

  const cliente = {
    get rpcChamadas() {
      return rpcChamadas;
    },
    get escritas() {
      return escritas;
    },
    async rpc() {
      rpcChamadas++;
      throw new Error("RPC proibida no teste.");
    },
    from(tabela) {
      if (!Object.hasOwn(tabelas, tabela)) {
        throw new Error("Tabela nao permitida.");
      }

      const filtros = [];
      let ordenacao = "";
      let contar = false;

      function linhas() {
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
          escritas++;
          throw new Error("INSERT proibido.");
        },
        update() {
          escritas++;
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

async function executar() {
  const arquivo = await criarXlsx();

  async function preparar(
    cliente,
    filiaisAutorizadas = [FILIAL]
  ) {
    return orquestrarPreparacaoConfirmacaoNotas({
      cliente,
      filiaisAutorizadas,
      tipo: "produtividade",
      buffer: arquivo,
      arquivoNome: "produtividade.xlsx",
      contentType: MIME,
    });
  }

  const cliente = clienteFicticio();
  const resultado = await preparar(cliente);

  assert.equal(resultado.quantidade, 1);
  assert.equal(resultado.novasPotenciais, 1);
  assert.equal(resultado.registros[0].colaboradorId, PESSOA);
  assert.equal(resultado.registros[0].filialId, FILIAL);
  assert.equal(resultado.registros[0].nota, 85.29);
  assert.match(resultado.sha256, /^[a-f0-9]{64}$/);
  assert.equal(
    resultado.comparacaoNotasVisiveisConcluida,
    true
  );
  assert.equal(
    resultado.necessitaRevalidacaoTransacional,
    true
  );
  assert.equal(resultado.coberturaGlobalVerificada, false);
  assert.equal(resultado.podeGravar, false);
  assert.equal(resultado.gravacaoExecutada, false);
  assert.equal(cliente.rpcChamadas, 0);
  assert.equal(cliente.escritas, 0);

  console.log(
    "APROVADO: XLSX, historico e notas integrados."
  );
  console.log(
    "APROVADO: categoria historica prevalece sobre atual."
  );
  console.log(
    "APROVADO: nenhuma RPC ou escrita executada."
  );

  for (const [nome, opcoes, filiais] of [
    ["nota existente", { notaExistente: true }, [FILIAL]],
    ["historico ausente", { semHistorico: true }, [FILIAL]],
    ["nao participante", { participa: false }, [FILIAL]],
    ["filial nao visivel", { filialVisivel: false }, [FILIAL]],
    [
      "filial nao autorizada",
      {},
      ["79000000-0000-4000-8000-000000000099"],
    ],
  ]) {
    const outro = clienteFicticio(opcoes);

    await assert.rejects(
      () => preparar(outro, filiais)
    );

    assert.equal(outro.rpcChamadas, 0);
    assert.equal(outro.escritas, 0);

    console.log("APROVADO: bloqueio de", nome);
  }

  console.log(
    "NENHUMA CONFIRMACAO OU GRAVACAO EXECUTADA."
  );
}

executar().catch(erro => {
  console.error("FALHA ORQUESTRACAO:", erro);
  process.exitCode = 1;
});
