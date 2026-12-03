"use strict";

const assert = require("node:assert/strict");

const {
  verificarConexaoPostgresqlPiloto,
} = require(
  "./importacoes/verificar-conexao-postgresql-piloto.cjs"
);

const base = Object.freeze({
  banco: "excelencia5_piloto",
  login: "excelencia_preparador_login_piloto",
  papel_atual: "excelencia_preparador_login_piloto",
  permite_login: true,
  superusuario: false,
  ignora_rls: false,
  cria_papeis: false,
  cria_bancos: false,
  replicacao: false,
  herda_privilegios: false,
  tls: true,
  row_security: "on",
  membro_papel_esperado: true,
  membro_papel_oposto: false,
});

let aprovados = 0;

function criarCliente(dados) {

  const chamadas = [];

  return {
    chamadas,

    async query(sql, parametros) {

      chamadas.push({ sql, parametros });

      // A verificacao deve ser somente leitura.

      assert.match(sql, /^\s*SELECT\b/i);

      assert.doesNotMatch(
        sql,
        /\b(?:INSERT|UPDATE|DELETE|GRANT|ALTER|TRUNCATE)\b/i
      );

      return {
        rows: [dados],
      };
    },
  };
}

async function teste(nome, executar) {

  await executar();

  aprovados++;

  console.log("APROVADO: " + nome);
}

async function negar(
  dados,
  finalidade = "preparacao"
) {

  await assert.rejects(
    () =>
      verificarConexaoPostgresqlPiloto({
        cliente: criarCliente(dados),
        finalidade,
      }),
    {
      message:
        "Identidade PostgreSQL piloto nao autorizada.",
    }
  );
}

async function executar() {

  await teste(
    "Preparador valido e consulta somente leitura",
    async () => {

      const cliente = criarCliente(base);

      const resultado =
        await verificarConexaoPostgresqlPiloto({
          cliente,
          finalidade: "preparacao",
        });

      assert.equal(
        resultado.identidadeVerificada,
        true
      );

      assert.equal(
        resultado.gravacaoExecutada,
        false
      );

      assert.equal(
        resultado.papel,
        "excelencia_notas_preparador_piloto"
      );

      assert.deepEqual(
        cliente.chamadas[0].parametros,
        [
          "excelencia_notas_preparador_piloto",
          "excelencia_notas_confirmador_piloto",
        ]
      );

      assert.equal(cliente.chamadas.length, 1);
    }
  );

  await teste(
    "Confirmador possui identidade independente",
    async () => {

      const cliente = criarCliente({
        ...base,
        login: "excelencia_confirmador_login_piloto",
        papel_atual:
          "excelencia_confirmador_login_piloto",
      });

      const resultado =
        await verificarConexaoPostgresqlPiloto({
          cliente,
          finalidade: "confirmacao",
        });

      assert.equal(
        resultado.papel,
        "excelencia_notas_confirmador_piloto"
      );

      assert.deepEqual(
        cliente.chamadas[0].parametros,
        [
          "excelencia_notas_confirmador_piloto",
          "excelencia_notas_preparador_piloto",
        ]
      );
    }
  );

  await teste(
    "Banco incorreto bloqueado",
    async () => {

      for (const banco of [
        "postgres",
        "excelencia5_homologacao",
        "excelencia5_producao",
        undefined,
      ]) {
        await negar({ ...base, banco });
      }
    }
  );

  await teste(
    "Login incorreto bloqueado",
    async () => {

      for (const login of [
        "postgres",
        "excelencia5_app",
        "excelencia_confirmador_login_piloto",
      ]) {
        await negar({ ...base, login });
      }
    }
  );

  await teste(
    "Papel previamente assumido bloqueado",
    async () => {

      await negar({
        ...base,
        papel_atual:
          "excelencia_notas_preparador_piloto",
      });
    }
  );

  await teste(
    "Privilegios administrativos bloqueados",
    async () => {

      for (const campo of [
        "superusuario",
        "ignora_rls",
        "cria_papeis",
        "cria_bancos",
        "replicacao",
        "herda_privilegios",
      ]) {
        await negar({
          ...base,
          [campo]: true,
        });
      }
    }
  );

  await teste(
    "Identidade sem login bloqueada",
    async () => {

      await negar({
        ...base,
        permite_login: false,
      });
    }
  );

  await teste(
    "Conexao sem TLS bloqueada",
    async () => {

      await negar({ ...base, tls: false });

      await negar({ ...base, tls: null });
    }
  );

  await teste(
    "Row security desabilitada bloqueada",
    async () => {

      await negar({
        ...base,
        row_security: "off",
      });
    }
  );

  await teste(
    "Papel esperado obrigatorio",
    async () => {

      await negar({
        ...base,
        membro_papel_esperado: false,
      });
    }
  );

  await teste(
    "Acumulo de papeis operacionais bloqueado",
    async () => {

      await negar({
        ...base,
        membro_papel_oposto: true,
      });
    }
  );

  await teste(
    "Resposta incompleta ou invalida bloqueada",
    async () => {

      for (const campo of Object.keys(base)) {

        const dados = { ...base };

        delete dados[campo];

        await negar(dados);
      }

      await negar(null);
    }
  );

  await teste(
    "Resultado ausente ou ambiguo bloqueado",
    async () => {

      for (const rows of [
        [],
        [base, base],
        null,
      ]) {

        await assert.rejects(
          () =>
            verificarConexaoPostgresqlPiloto({
              cliente: {
                query: async () => ({ rows }),
              },
              finalidade: "preparacao",
            })
        );
      }
    }
  );

  await teste(
    "Erro de conexao nao revela detalhes internos",
    async () => {

      await assert.rejects(
        () =>
          verificarConexaoPostgresqlPiloto({
            cliente: {
              query: async () => {
                throw new Error(
                  "SEGREDO-FICTICIO"
                );
              },
            },
            finalidade: "preparacao",
          }),
        {
          message:
            "Identidade PostgreSQL piloto nao autorizada.",
        }
      );
    }
  );

  await teste(
    "Finalidade invalida nao consulta PostgreSQL",
    async () => {

      const cliente = criarCliente(base);

      for (const finalidade of [
        "administrador",
        "__proto__",
        "constructor",
        undefined,
      ]) {

        await assert.rejects(
          () =>
            verificarConexaoPostgresqlPiloto({
              cliente,
              finalidade,
            })
        );
      }

      assert.equal(
        cliente.chamadas.length,
        0
      );
    }
  );

  await teste(
    "Preparador nao pode atuar como confirmador",
    async () => {

      await negar(base, "confirmacao");
    }
  );

  console.log(
    "\n" + aprovados +
    " testes de identidade PostgreSQL aprovados."
  );

  console.log(
    "NENHUMA CONEXAO REAL EXECUTADA."
  );
}

executar().catch(erro => {
  console.error(erro);
  process.exitCode = 1;
});
