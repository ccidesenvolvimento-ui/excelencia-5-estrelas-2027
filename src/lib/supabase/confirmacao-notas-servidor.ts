import "server-only";

import { Pool } from "pg";
import { isIPv4 } from "node:net";

// Candidata exclusivamente para CI descartavel.
// Nao aceita credenciais corporativas.

export function confirmacaoCiHabilitada(): boolean {
  return (
    process.env.GITHUB_ACTIONS === "true" &&
    process.env.CI === "true" &&
    Boolean(process.env.GITHUB_RUN_ID) &&
    process.env.EXCELENCIA_NOTAS_TESTE_FICTICIO === "1" &&
    process.env.EXCELENCIA_AUTH_GUARD_ENABLED === "true" &&
    process.env.EXCELENCIA_IMPORTACOES_NOTAS_PREPARACAO_ENABLED === "true" &&
    process.env.EXCELENCIA_IMPORTACOES_NOTAS_CONFIRMACAO_ENABLED === "true" &&
    process.env.EXCELENCIA_NOTAS_PERSISTENCIA_CI === "true" &&
    process.env.EXCELENCIA_NOTAS_CONFIRMACAO_CI === "true" &&
    !process.env.SUPABASE_URL &&
    !process.env.SUPABASE_SERVICE_ROLE_KEY &&
    !process.env.SUPABASE_PROJECT_REF &&
    !process.env.DATABASE_URL
  );
}

type Entrada = {
  preparacaoId: string;
  usuarioId: string;
  buffer: Buffer;
  lote: unknown;
  chave: Buffer;
};

type Resultado = {
  preparacaoId: string;
  importacaoId: string;
  inseridos: number;
  preparacaoConsumida: true;
  gravacaoExecutada: true;
};

export async function confirmarNotasServidor(
  entrada: Entrada
): Promise<Resultado> {

  if (!confirmacaoCiHabilitada()) {
    throw new Error(
      "Confirmacao CI indisponivel."
    );
  }

  const host =
    process.env.EXCELENCIA_CI_PG_HOST;

  const password =
    process.env.EXCELENCIA_CI_CONFIRMADOR_PASSWORD;

  if (
    !host ||
    !isIPv4(host) ||
    !password ||
    !/^[a-f0-9]{64}$/.test(password)
  ) {
    throw new Error(
      "Configuracao PostgreSQL invalida."
    );
  }

  const {
    confirmarPreparacaoPostgresql,
  } = require(
    "../../../scripts/importacoes/gateway-postgresql-confirmacao.cjs"
  ) as {
    confirmarPreparacaoPostgresql: (
      dados: Entrada & { pool: Pool }
    ) => Promise<Resultado>;
  };

  const pool = new Pool({
    host,
    password,
    port: 5432,
    database: "excelencia5_homologacao",
    user: "excelencia_confirmador_gateway_ci",
    max: 1,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 5000,
    statement_timeout: 15000,
    ssl: false,
  });

  try {
    return await confirmarPreparacaoPostgresql({
      ...entrada,
      pool,
    });
  } finally {
    await pool.end();
  }
}
