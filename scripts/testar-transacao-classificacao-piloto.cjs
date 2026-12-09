"use strict";

const contextoClassificacaoReal = require(
  "./rh0034/validar-contexto-classificacao-piloto.cjs"
);

const assert = require("node:assert/strict");
const Module = require("node:module");

const ID =
  "84000000-0000-4000-8000-000000000099";

const HISTORICO =
  "84000000-0000-4000-8000-000000000098";

const USUARIO =
  "85000000-0000-4000-8000-000000000003";

const LOGIN =
  "excelencia_rh0034_login_piloto";

const PAPEL =
  "excelencia_rh0034_confirmador_piloto";

const entrada = {
  colaboradorId: ID,
  operacaoId: HISTORICO,
  decisao: {
    tipo: "automatica",
    categoriaId: 6
  },
  motivo: "Teste transacional de classificacao"
};

const env = {
  EXCELENCIA_RH0034_CLASSIFICACAO_PERSISTENCIA_LAB:
    "true"
};

const caminho = require.resolve(
  "./rh0034/confirmacao-classificacao-piloto.cjs"
);

const carregarOriginal = Module._load;

let total = 0;

async function testar(
  cenario,
  operacaoInvalida
) {

  const consultas = [];

  let conexoes = 0;
  let encerramentos = 0;
  let autenticacoes = 0;
  let chamadasFuncao = 0;
  let configuracoes = 0;

  const sessao = {
    usuarioId: USUARIO,
    authUsuarioId: USUARIO,
    sessaoId: HISTORICO,
    expiraEm: Date.now() + 60000
  };

  class ClienteSimulado {

    async connect() {

      conexoes++;

      if (cenario === "falha_conexao") {
        throw new Error("Conexao simulada recusada");
      }

    }

    async query(sql, parametros = []) {

      const comando = sql.trim();

      consultas.push(comando);

      if (
        comando.includes(
          "current_database() AS banco"
        )
      ) {

        return {
          rows: [{
            banco:
              cenario === "banco_incorreto"
                ? "banco-incorreto"
                : "excelencia5_piloto",

            papel: LOGIN,

            login: LOGIN,

            leitura: "on",

            tls:
              cenario !== "tls_ausente"
          }]
        };

      }

      if (comando.startsWith("BEGIN")) {
        return { command: "BEGIN" };
      }

      if (
        comando.startsWith("SET LOCAL ROLE") ||
        comando.startsWith("SET LOCAL")
      ) {
        return { command: "SET" };
      }

      if (
        comando.includes(
          "current_user::text AS papel"
        )
      ) {

        return {
          rows: [{
            papel:
              cenario === "papel_incorreto"
                ? LOGIN
                : PAPEL,

            login: LOGIN,

            leitura: "off"
          }]
        };

      }

      if (comando.includes("set_config")) {

        return {
          rows: [{
            set_config: parametros[1]
          }]
        };

      }

      if (
        comando.includes(
          "pg_catalog.current_setting"
        ) &&
        comando.includes(
          "request.jwt.claim.sub"
        )
      ) {

        return {
          rows: [{
            usuario:
              cenario === "identidade_incorreta"
                ? ID
                : USUARIO
          }]
        };

      }

      if (
        comando.includes(
          ".confirmar_classificacao_vinculada("
        )
      ) {

        chamadasFuncao++;

        assert.deepEqual(parametros, [
          ID,
          "automatica",
          6,
          entrada.motivo,
          HISTORICO,
          "85000000-0000-4000-8000-000000000011"
        ]);

        if (cenario === "permissao_recusada") {

          const erro = new Error(
            "Permissao recusada pelo SQL"
          );

          erro.code = "42501";

          throw erro;

        }

        if (cenario === "bloqueio_concorrente") {

          const erro = new Error(
            "Tempo de bloqueio excedido"
          );

          erro.code = "55P03";

          throw erro;

        }

        if (cenario === "sessao_expirada") {
          sessao.expiraEm = Date.now() - 1;
        }

        return {
          rows: [{
            resultado: {
              colaboradorId: ID,

              historicoId: HISTORICO,

              operacaoId:
                cenario === "operacao_divergente"
                  ? ID
                  : HISTORICO,

              categoriaId:
                cenario === "resultado_divergente"
                  ? 5
                  : 6,

              status: "automatica",

              gravacaoTransacionalExecutada: true
            }
          }]
        };

      }

      if (comando === "COMMIT") {

        if (cenario === "commit_desconhecido") {

          const erro = new Error(
            "Conexao perdida durante COMMIT"
          );

          erro.code = "08006";

          throw erro;

        }

        return {
          command:
            cenario === "commit_inconsistente"
              ? "ROLLBACK"
              : "COMMIT"
        };

      }

      if (comando === "ROLLBACK") {
        return { command: "ROLLBACK" };
      }

      throw new Error(
        "Consulta nao prevista pelo teste"
      );

    }

    async end() {
      encerramentos++;
    }

  }

  Module._load = function(
    request,
    parent,
    isMain
  ) {

    if (
      request ===
        "./validar-contexto-classificacao-piloto.cjs"
    ) {

      return contextoClassificacaoReal;

    }



    if (request === "pg") {

      return {
        Client: ClienteSimulado
      };

    }

    if (
      request ===
        "./gateway-confirmacao-piloto.cjs"
    ) {

      return {
        configurarRh0034(config) {

          configuracoes++;

          assert.equal(config, env);

          return {};

        }
      };

    }

    if (
      request ===
        "../importacoes/sessao-auth-piloto.cjs"
    ) {

      return {
        async obterSessaoAuthPiloto(dados) {

          autenticacoes++;

          assert.equal(dados.env, env);

          assert.equal(
            dados.accessToken,
            "token-exclusivamente-ficticio"
          );

          if (cenario === "auth_recusado") {

            throw new Error(
              "Autenticacao simulada recusada"
            );

          }

          return sessao;

        }
      };

    }

    // Nao permitir dependencias inesperadas
    // durante o teste do gateway.

    throw new Error(
      "Dependencia externa nao autorizada"
    );

  };

  try {

    delete require.cache[caminho];

    const {
      confirmarClassificacaoInicialPiloto
    } = carregarOriginal(
      caminho,
      module,
      false
    );

    let resposta;
    let falha;

    try {

      resposta =
        await confirmarClassificacaoInicialPiloto({
          accessToken:
            "token-exclusivamente-ficticio",

          contextoVerificado: Object.freeze({
            usuarioId: USUARIO,
            filialId:
              "85000000-0000-4000-8000-000000000011",
            colaboradorId: ID,
            operacaoId: HISTORICO,
            finalidade: "confirmacao",
            expiraEm: Date.now() + 300000
          }),

          entrada:
            cenario === "identificador_invalido"
              ? {
                  ...entrada,
                  operacaoId: operacaoInvalida
                }
              : entrada,
          env
        });

    } catch (erro) {
      falha = erro;
    }

    const commits = consultas.filter(
      q => q === "COMMIT"
    ).length;

    const rollbacks = consultas.filter(
      q => q === "ROLLBACK"
    ).length;

    assert.equal(
      configuracoes,
      cenario === "identificador_invalido" ? 0 : 1,
      "Quantidade de configuracoes: " + cenario
    );

    if (cenario === "identificador_invalido") {

      assert.ok(falha instanceof Error);

      assert.match(
        falha.message,
        /Identificador de operacao invalido/
      );

      assert.equal(resposta, undefined);
      assert.equal(autenticacoes, 0);
      assert.equal(conexoes, 0);
      assert.equal(encerramentos, 0);
      assert.equal(chamadasFuncao, 0);
      assert.equal(consultas.length, 0);
      assert.equal(commits, 0);
      assert.equal(rollbacks, 0);

      total++;

      console.log(
        `APROVADO [${total}]: identificador invalido recusado`
      );

      return;

    }

    assert.equal(autenticacoes, 1);

    if (cenario === "sucesso") {

      assert.equal(falha, undefined);

      assert.equal(
        resposta.estado,
        "confirmada"
      );

      assert.equal(
        resposta.confirmacaoComprovada,
        true
      );

      assert.equal(
        resposta.gravacaoExecutada,
        true
      );

      assert.equal(
        resposta.historicoId,
        HISTORICO
      );

      assert.equal(
        resposta.operacaoId,
        HISTORICO
      );

      assert.equal(
        resposta.reenvioAutomaticoPermitido,
        false
      );

      assert.equal(commits, 1);
      assert.equal(rollbacks, 0);
      assert.equal(chamadasFuncao, 1);

    } else {

      assert.ok(
        falha instanceof Error
      );

      assert.equal(resposta, undefined);

      if (
        cenario === "commit_desconhecido" ||
        cenario === "commit_inconsistente"
      ) {

        assert.equal(commits, 1);
        assert.equal(rollbacks, 0);
        assert.equal(chamadasFuncao, 1);

        assert.equal(
          falha.resultadoDesconhecido,
          true
        );

        assert.equal(
          falha.reenvioAutomaticoPermitido,
          false
        );

        assert.deepEqual(
          falha.referenciaConciliacao,
          {
            colaboradorId: ID,
            operacaoId: HISTORICO,
            historicoId: HISTORICO
          }
        );

      } else {

        assert.equal(commits, 0);

        if (cenario === "auth_recusado") {

          assert.equal(conexoes, 0);
          assert.equal(encerramentos, 0);
          assert.equal(chamadasFuncao, 0);

        } else {

          assert.equal(
            falha.resultadoDesconhecido,
            false
          );

          assert.equal(
            falha.reenvioAutomaticoPermitido,
            false
          );

          const iniciou = consultas.some(
            q => q.startsWith("BEGIN")
          );

          assert.equal(
            rollbacks,
            iniciou ? 1 : 0
          );

        }

        if (cenario === "permissao_recusada") {
          assert.equal(falha.code, "42501");
        }

        if (cenario === "bloqueio_concorrente") {
          assert.equal(falha.code, "55P03");
        }

      }

    }

    if (cenario !== "auth_recusado") {
      assert.equal(conexoes, 1);
      assert.equal(encerramentos, 1);
    }

    assert.ok(chamadasFuncao <= 1);

    total++;

    console.log(
      `APROVADO [${total}]: ${cenario}`
    );

  } finally {

    Module._load = carregarOriginal;

    delete require.cache[caminho];

  }

}

async function executar() {

  for (const cenario of [

    "sucesso",

    "auth_recusado",

    "falha_conexao",

    "banco_incorreto",

    "tls_ausente",

    "papel_incorreto",

    "identidade_incorreta",

    "permissao_recusada",

    "bloqueio_concorrente",

    "resultado_divergente",

    "operacao_divergente",

    "sessao_expirada",

    "commit_desconhecido",

    "commit_inconsistente"

  ]) {

    await testar(cenario);

  }

  for (const invalido of [

    undefined,

    null,

    "",

    "identificador-invalido",

    "00000000-0000-0000-0000-000000000000",

    "ABCDEF12-1234-4567-89AB-123456789ABC",

    "abcdef12-1234-1567-89ab-123456789abc",

    "abcdef12-1234-4567-79ab-123456789abc"

  ]) {

    await testar(
      "identificador_invalido",
      invalido
    );

  }

  assert.equal(total, 22);

  console.log(
    "TOTAL DE CENARIOS TRANSACIONAIS: 22"
  );

  console.log(
    "SEM CONEXAO REAL COM AUTH OU POSTGRESQL."
  );

}

executar().catch(erro => {

  console.error(
    "FALHA:",
    erro.name,
    erro.message,
    erro.stack
  );

  process.exitCode = 1;

});
