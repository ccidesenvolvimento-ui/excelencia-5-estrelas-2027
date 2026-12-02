import "server-only";

import { Pool } from "pg";
import { isIPv4 } from "node:net";

// Integracao candidata, exclusivamente para CI.
// Nenhuma credencial de producao e aceita.

function exigirAmbienteDescartavel() {
  if (
    process.env.GITHUB_ACTIONS !== "true" ||
    process.env.CI !== "true" ||
    !process.env.GITHUB_RUN_ID ||
    process.env.EXCELENCIA_NOTAS_TESTE_FICTICIO !== "1" ||
    process.env.EXCELENCIA_NOTAS_PERSISTENCIA_CI !== "true" ||
    process.env.SUPABASE_URL ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_PROJECT_REF ||
    process.env.DATABASE_URL
  ) {
    throw new Error("Persistencia CI indisponivel.");
  }

  const host = process.env.EXCELENCIA_CI_PG_HOST;
  const password = process.env.EXCELENCIA_CI_PG_PASSWORD;

  if (
    !host ||
    !isIPv4(host) ||
    !password ||
    !/^[a-f0-9]{64}$/.test(password)
  ) {
    throw new Error("Configuracao PostgreSQL invalida.");
  }

  return { host, password };
}

type Entrada = {
  vinculo: Record<string, unknown>;
  usuarioId: string;
  chave: Buffer;
};

type Resultado = {
  identificador: string;
  expiraEm: number;
  persistenciaConfirmada: true;
  necessitaRevalidacaoTransacional: true;
  podeGravar: false;
  gravacaoExecutada: false;
};

export async function persistirPreparacaoServidor({
  vinculo,
  usuarioId,
  chave,
}: Entrada): Promise<Resultado> {
  const configuracao = exigirAmbienteDescartavel();

  const {
    criarEnvelopeTemporalNotas,
  } = require(
    "../../../scripts/importacoes/envelope-temporal-notas.cjs"
  );

  const {
    persistirEnvelopePreparacaoNotas,
  } = require(
    "../../../scripts/importacoes/persistir-envelope-preparacao-notas.cjs"
  );

  const {
    registrarPreparacaoPostgresql,
  } = require(
    "../../../scripts/importacoes/gateway-postgresql-preparacoes.cjs"
  );

  const pool = new Pool({
    ...configuracao,
    port: 5432,
    database: "excelencia5_homologacao",
    user: "excelencia_preparador_login_ci",
    max: 1,
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
    ssl: false,
  });

  try {
    const envelope = criarEnvelopeTemporalNotas({
      vinculoConfiavel: vinculo,
      chave,
    });

    const resultado =
      await persistirEnvelopePreparacaoNotas({
        envelope,
        usuarioId,
        chave,
        inserir: (registro: Record<string, unknown>) =>
          registrarPreparacaoPostgresql({
            pool,
            registro,
          }),
      });

    if (
      resultado.persistenciaConfirmada !== true ||
      resultado.podeGravar !== false ||
      resultado.gravacaoExecutada !== false ||
      resultado.necessitaRevalidacaoTransacional !== true ||
      !/^[a-f0-9]{32}$/.test(resultado.identificador) ||
      !Number.isSafeInteger(resultado.expiraEm)
    ) {
      throw new Error("Persistencia inconsistente.");
    }

    return resultado;
  } finally {
    await pool.end();
  }
}
