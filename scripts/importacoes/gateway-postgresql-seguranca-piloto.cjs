"use strict";

const {

  executarTransacaoPiloto

} = require(
  "./transacao-postgresql-piloto.cjs"
);

const {

  executarLeituraPiloto

} = require(
  "./transacao-leitura-piloto.cjs"
);

const {

  conciliarXlsxSeguranca

} = require(
  "./conciliar-xlsx-seguranca.cjs"
);

const {

  criarPreparacaoSeguranca,

  validarPreparacaoSeguranca

} = require(
  "./vincular-preparacao-seguranca.cjs"
);

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const ID = /^[a-f0-9]{32}$/;

function exigirAmbiente(env) {

  if (

    env.EXCELENCIA_NOTAS_AMBIENTE !==
      "piloto"

    || env.EXCELENCIA_PILOTO_PG_DATABASE !==
      "excelencia5_piloto"

    || env.EXCELENCIA_AUTH_GUARD_ENABLED !==
      "true"

    || env.EXCELENCIA_SEGURANCA_PILOTO_ENABLED !==
      "true"

    || env.EXCELENCIA_SEGURANCA_GATEWAY_ENABLED !==
      "true"

    || env.CI

    || env.GITHUB_ACTIONS

    || env.DATABASE_URL

    || env.SUPABASE_SERVICE_ROLE_KEY

    || env.NODE_TLS_REJECT_UNAUTHORIZED === "0"

  ) {

    throw new Error(
      "Gateway de Seguranca bloqueado."
    );

  }

}

function chaveOperacional(env) {

  const valor =
    env.EXCELENCIA_SEGURANCA_HMAC_KEY_HEX;

  if (
    typeof valor !== "string" ||
    !/^[a-f0-9]{64}$/.test(valor)
  ) {

    throw new Error(
      "Chave de Seguranca indisponivel."
    );

  }

  for (const nome of [

    "EXCELENCIA_NOTAS_HMAC_KEY_HEX",

    "EXCELENCIA_RH0034_HMAC_KEY",

    "EXCELENCIA_PILOTO_PG_PREPARADOR_PASSWORD",

    "EXCELENCIA_PILOTO_PG_CONFIRMADOR_PASSWORD",

    "EXCELENCIA_PILOTO_PG_LEITOR_PASSWORD"

  ]) {

    if (env[nome] === valor) {

      throw new Error(
        "Chave de Seguranca nao exclusiva."
      );

    }

  }

  return Buffer.from(valor, "hex");

}

function respostaUnica(resposta) {

  if (

    resposta.rows?.length !== 1

    || !resposta.rows[0]?.resultado

    || typeof resposta.rows[0].resultado
       !== "object"

  ) {

    throw new Error(
      "Resposta PostgreSQL inconsistente."
    );

  }

  return resposta.rows[0].resultado;

}

async function reconstruir({

  env,

  usuarioId,

  filiaisAutorizadas,

  empresaId,

  filialId,

  competencia,

  tipo,

  buffer,

  arquivoNome

}) {

  return executarLeituraPiloto({

    env,

    usuarioId,

    async executar(cliente) {

      return conciliarXlsxSeguranca({

        cliente,

        filiaisAutorizadas,

        empresaId,

        filialId,

        competencia,

        tipo,

        buffer,

        arquivoNome

      });

    }

  });

}

async function prepararSegurancaPiloto({

  env = process.env,

  usuarioId,

  filiaisAutorizadas,

  empresaId,

  filialId,

  competencia,

  tipo,

  buffer,

  arquivoNome

}) {

  exigirAmbiente(env);

  const chave = chaveOperacional(env);

  const lote = await reconstruir({

    env,

    usuarioId,

    filiaisAutorizadas,

    empresaId,

    filialId,

    competencia,

    tipo,

    buffer,

    arquivoNome

  });

  const preparacao = criarPreparacaoSeguranca({

    usuarioId,

    buffer,

    lote,

    chave

  });

  validarPreparacaoSeguranca({

    usuarioId,

    buffer,

    lote,

    chave,

    preparacao

  });

  const recibo = await executarTransacaoPiloto({

    env,

    finalidade: "preparacao",

    usuarioId,

    async executar(cliente) {

      const resposta = await cliente.query(

        `SELECT
          excelencia_seguranca_privado_piloto.registrar_preparacao(
            $1::jsonb,
            $2::jsonb
          ) AS resultado`,

        [

          JSON.stringify(preparacao),

          JSON.stringify(lote)

        ]

      );

      const r = respostaUnica(resposta);

      if (

        r.preparacaoId !==
          preparacao.identificador

        || r.persistenciaConfirmada !== true

        || r.fonteFechada !== false

        || r.gravacaoExecutada !== false

      ) {

        throw new Error(
          "Recibo de preparacao inconsistente."
        );

      }

      return r;

    }

  });

  return {

    ...recibo,

    // Comprovante para uso interno do servidor.
    // Nao devolver automaticamente pela API.

    preparacao,

    quantidade: lote.quantidade,

    totalParticipantes:
      lote.participantes.length

  };

}

async function confirmarSegurancaPiloto({

  env = process.env,

  usuarioId,

  filiaisAutorizadas,

  preparacao,

  buffer,

  arquivoNome,

  declaracaoFechamento

}) {

  exigirAmbiente(env);

  if (

    env.EXCELENCIA_SEGURANCA_CONFIRMACAO_ENABLED
      !== "true"

    || declaracaoFechamento !== true

    || !preparacao

    || !ID.test(preparacao.identificador)

    || preparacao.usuarioId !== usuarioId

  ) {

    throw new Error(
      "Confirmacao de Seguranca bloqueada."
    );

  }

  const chave = chaveOperacional(env);

  const lote = await reconstruir({

    env,

    usuarioId,

    filiaisAutorizadas,

    empresaId: preparacao.empresaId,

    filialId: preparacao.filialId,

    competencia: preparacao.competencia,

    tipo: preparacao.tipo,

    buffer,

    arquivoNome

  });

  validarPreparacaoSeguranca({

    preparacao,

    usuarioId,

    buffer,

    lote,

    chave

  });

  return executarTransacaoPiloto({

    env,

    finalidade: "confirmacao",

    usuarioId,

    async executar(cliente) {

      const resposta = await cliente.query(

        `SELECT
          excelencia_seguranca_privado_piloto.confirmar_preparacao(
            $1::text,
            $2::jsonb,
            $3::jsonb,
            $4::boolean
          ) AS resultado`,

        [

          preparacao.identificador,

          JSON.stringify(preparacao),

          JSON.stringify(lote),

          true

        ]

      );

      const r = respostaUnica(resposta);

      if (

        r.preparacaoId !==
          preparacao.identificador

        || !UUID.test(r.importacaoId)

        || !UUID.test(r.fonteId)

        || r.preparacaoConsumida !== true

        || r.gravacaoExecutada !== true

        || r.fonteFechada !== true

        || typeof r.competenciaFechada
          !== "boolean"

        || r.notasInseridas !== (

          r.competenciaFechada

            ? lote.participantes.length

            : 0

        )

      ) {

        throw new Error(
          "Recibo de Seguranca inconsistente."
        );

      }

      if (

        r.competenciaFechada

        && (

          !UUID.test(r.fechamentoId)

          || !Number.isInteger(
            r.totalPenalizados
          )

          || r.totalPenalizados < 0

          || r.totalPenalizados >
             r.notasInseridas

        )

      ) {

        throw new Error(
          "Fechamento final inconsistente."
        );

      }

      return r;

    }

  });

}

async function conciliarSegurancaPiloto({

  env = process.env,

  usuarioId,

  preparacaoId

}) {

  exigirAmbiente(env);

  if (!ID.test(preparacaoId)) {

    throw new Error(
      "Identificador invalido."
    );

  }

  return executarTransacaoPiloto({

    env,

    finalidade: "confirmacao",

    usuarioId,

    async executar(cliente) {

      const resposta = await cliente.query(

        `SELECT
          excelencia_seguranca_privado_piloto.conciliar_preparacao(
            $1::text
          ) AS resultado`,

        [preparacaoId]

      );

      const r = respostaUnica(resposta);

      if (

        r.preparacaoId !== preparacaoId

        || ![
          "pendente",
          "expirada",
          "confirmada"
        ].includes(r.estado)

        || r.permiteReenvio !== false

        || r.resultadoDefinitivo !== (
          r.estado === "confirmada"
        )

      ) {

        throw new Error(
          "Conciliacao inconsistente."
        );

      }

      return r;

    }

  });

}


async function recuperarPreparacaoSegurancaPiloto({
  env = process.env,
  usuarioId,
  preparacaoId
}) {

  exigirAmbiente(env);

  if (
    env.EXCELENCIA_SEGURANCA_CONFIRMACAO_ENABLED !== "true"
    || !ID.test(preparacaoId)
  ) {
    throw new Error("Recuperacao de Seguranca bloqueada.");
  }

  return executarTransacaoPiloto({

    env,

    finalidade: "confirmacao",

    usuarioId,

    async executar(cliente) {

      const resposta = await cliente.query(

        `SELECT
          excelencia_seguranca_privado_piloto.recuperar_preparacao(
            $1::text
          ) AS resultado`,

        [preparacaoId]

      );

      const r = respostaUnica(resposta);

      if (
        r.identificador !== preparacaoId
        || r.usuarioId !== usuarioId
      ) {
        throw new Error("Comprovante inconsistente.");
      }

      return r;

    }

  });

}

module.exports = {
  recuperarPreparacaoSegurancaPiloto,

  prepararSegurancaPiloto,

  confirmarSegurancaPiloto,

  conciliarSegurancaPiloto

};
