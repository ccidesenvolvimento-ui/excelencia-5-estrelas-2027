"use strict";

const assert = require("node:assert/strict");

const {
  conectarPostgresqlPiloto,
} = require(
  "./importacoes/conectar-postgresql-piloto.cjs"
);

// Exclusivamente credenciais e conexoes ficticias.

const env = Object.freeze({
  EXCELENCIA_NOTAS_AMBIENTE: "piloto",
  EXCELENCIA_NOTAS_PILOTO_ENABLED: "true",
  EXCELENCIA_AUTH_GUARD_ENABLED: "true",
  EXCELENCIA_IMPORTACOES_NOTAS_PREPARACAO_ENABLED: "true",
  EXCELENCIA_IMPORTACOES_NOTAS_CONFIRMACAO_ENABLED: "true",
  EXCELENCIA_PILOTO_PG_HOST: "postgres.piloto.example",
  EXCELENCIA_PILOTO_PG_IP: "192.0.2.10",
  EXCELENCIA_PILOTO_PG_CA:
    "-----BEGIN CERTIFICATE-----\\nFICTICIO\\n-----END CERTIFICATE-----",

  EXCELENCIA_PILOTO_PG_DATABASE: "excelencia5_piloto",
  EXCELENCIA_PILOTO_PG_PORT: "5432",
  EXCELENCIA_PILOTO_PG_PREPARADOR_PASSWORD:
    "a".repeat(64),
  EXCELENCIA_PILOTO_PG_CONFIRMADOR_PASSWORD:
    "b".repeat(64),
});

function fixture(opcoes = {}) {

  const chamadas = [];

  let configuracao;

  const cliente = {

    async query(sql, parametros) {

      chamadas.push("query");

      assert.match(sql, /^\s*SELECT\b/i);

      assert.doesNotMatch(
        sql,
        /\b(?:INSERT|UPDATE|DELETE|ALTER|GRANT|TRUNCATE)\b/i
      );

      if (opcoes.falhaConsulta) {
        throw new Error("ERRO-INTERNO-FICTICIO");
      }

      assert.equal(parametros.length, 2);

      return {
        rows: [{
          banco: "excelencia5_piloto",
          login: configuracao.user,
          papel_atual: configuracao.user,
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
          ...opcoes.identidade,
        }],
      };
    },

    release(descartar) {

      chamadas.push("release");

      assert.equal(descartar, true);

      if (opcoes.falhaRelease) {
        throw new Error("ERRO-RELEASE-FICTICIO");
      }
    },
  };

  return {

    chamadas,
    cliente,

    criarPool(config) {

      chamadas.push("pool");

      configuracao = config;

      assert.equal(
        config.ssl.rejectUnauthorized,
        true
      );

      if (opcoes.falhaPool) {
        throw new Error("ERRO-POOL-FICTICIO");
      }

      return {

        async connect() {

          chamadas.push("connect");

          if (opcoes.falhaConnect) {
            throw new Error("ERRO-CONNECT-FICTICIO");
          }

          return cliente;
        },

        async end() {

          chamadas.push("end");

          if (opcoes.falhaEnd) {
            throw new Error("ERRO-END-FICTICIO");
          }
        },
      };
    },
  };
}

let aprovados = 0;

async function teste(nome, executar) {

  await executar();

  aprovados++;

  console.log("APROVADO: " + nome);
}

async function abrir(f, finalidade = "preparacao", ambiente = env) {

  return conectarPostgresqlPiloto({
    env: ambiente,
    finalidade,
    criarPool: f.criarPool,
  });
}

async function negar(f) {

  await assert.rejects(
    () => abrir(f),
    {
      message:
        "Conexao PostgreSQL piloto indisponivel.",
    }
  );
}

async function executar() {

  await teste(
    "Configuracao invalida nao cria pool",
    async () => {

      const f = fixture();

      await assert.rejects(
        () => abrir(f, "preparacao", {})
      );

      assert.deepEqual(f.chamadas, []);
    }
  );

  await teste(
    "Preparador recebe conexao verificada",
    async () => {

      const f = fixture();

      const conexao = await abrir(f);

      assert.equal(
        conexao.cliente,
        f.cliente
      );

      assert.equal(
        conexao.identidade.login,
        "excelencia_preparador_login_piloto"
      );

      assert.equal(
        conexao.identidade.gravacaoExecutada,
        false
      );

      assert.deepEqual(
        f.chamadas,
        ["pool", "connect", "query"]
      );

      await conexao.encerrar();

      assert.deepEqual(
        f.chamadas,
        ["pool", "connect", "query", "release", "end"]
      );
    }
  );

  await teste(
    "Confirmador recebe identidade independente",
    async () => {

      const f = fixture();

      const conexao =
        await abrir(f, "confirmacao");

      assert.equal(
        conexao.identidade.login,
        "excelencia_confirmador_login_piloto"
      );

      await conexao.encerrar();
    }
  );

  await teste(
    "Confirmacao desabilitada nao abre conexao",
    async () => {

      const f = fixture();

      await assert.rejects(
        () =>
          abrir(f, "confirmacao", {
            ...env,
            EXCELENCIA_IMPORTACOES_NOTAS_CONFIRMACAO_ENABLED:
              "false",
          })
      );

      assert.deepEqual(f.chamadas, []);
    }
  );

  await teste(
    "Banco incorreto descarta conexao",
    async () => {

      const f = fixture({
        identidade: { banco: "postgres" },
      });

      await negar(f);

      assert.deepEqual(
        f.chamadas,
        ["pool", "connect", "query", "release", "end"]
      );
    }
  );

  await teste(
    "Identidade privilegiada descarta conexao",
    async () => {

      const f = fixture({
        identidade: { superusuario: true },
      });

      await negar(f);

      assert.deepEqual(
        f.chamadas,
        ["pool", "connect", "query", "release", "end"]
      );
    }
  );

  await teste(
    "TLS ausente descarta conexao",
    async () => {

      const f = fixture({
        identidade: { tls: false },
      });

      await negar(f);

      assert.deepEqual(
        f.chamadas,
        ["pool", "connect", "query", "release", "end"]
      );
    }
  );

  await teste(
    "Falha de criacao do pool e sanitizada",
    async () => {

      const f = fixture({ falhaPool: true });

      await negar(f);

      assert.deepEqual(
        f.chamadas,
        ["pool"]
      );
    }
  );

  await teste(
    "Falha ao conectar encerra pool",
    async () => {

      const f = fixture({
        falhaConnect: true,
      });

      await negar(f);

      assert.deepEqual(
        f.chamadas,
        ["pool", "connect", "end"]
      );
    }
  );

  await teste(
    "Falha de verificacao descarta conexao",
    async () => {

      const f = fixture({
        falhaConsulta: true,
      });

      await negar(f);

      assert.deepEqual(
        f.chamadas,
        ["pool", "connect", "query", "release", "end"]
      );
    }
  );

  await teste(
    "Encerramento repetido nao reutiliza conexao",
    async () => {

      const f = fixture();

      const conexao = await abrir(f);

      await conexao.encerrar();

      await conexao.encerrar();

      assert.equal(
        f.chamadas.filter(x => x === "release").length,
        1
      );

      assert.equal(
        f.chamadas.filter(x => x === "end").length,
        1
      );
    }
  );

  await teste(
    "Falha no release nao impede tentativa de encerrar pool",
    async () => {

      const f = fixture({
        falhaRelease: true,
      });

      const conexao = await abrir(f);

      await assert.rejects(
        () => conexao.encerrar(),
        {
          message:
            "Encerramento PostgreSQL piloto indisponivel.",
        }
      );

      assert.ok(f.chamadas.includes("end"));
    }
  );

  await teste(
    "Falha de encerramento nao expoe detalhes internos",
    async () => {

      const f = fixture({
        falhaEnd: true,
      });

      const conexao = await abrir(f);

      await assert.rejects(
        () => conexao.encerrar(),
        {
          message:
            "Encerramento PostgreSQL piloto indisponivel.",
        }
      );
    }
  );

  await teste(
    "Falhas de limpeza preservam erro sanitizado",
    async () => {

      const f = fixture({
        falhaConsulta: true,
        falhaRelease: true,
        falhaEnd: true,
      });

      await negar(f);

      assert.ok(f.chamadas.includes("end"));
    }
  );

  console.log(
    "\n" + aprovados +
    " testes de conexao integrada aprovados."
  );

  console.log(
    "SEM REDE, BANCO OU CREDENCIAIS REAIS."
  );
}

executar().catch(erro => {
  console.error(erro);
  process.exitCode = 1;
});
