import "server-only";

type EntradaPreparacao = {
  usuarioId: string;
  vinculo: Record<string, unknown>;
  chave: Buffer;
};

type EntradaConfirmacao = {
  preparacaoId: string;
  usuarioId: string;
  buffer: Buffer;
  lote: unknown;
  chave: Buffer;
};

type EntradaConsulta = {
  preparacaoId: string;
  usuarioId: string;
};

type ResultadoPreparacao = {
  identificador: string;
  expiraEm: number;
  persistenciaConfirmada: true;
  necessitaRevalidacaoTransacional: true;
  podeGravar: false;
  gravacaoExecutada: false;
};

type ResultadoConfirmacao = {
  preparacaoId: string;
  importacaoId: string;
  inseridos: number;
  preparacaoConsumida: true;
  gravacaoExecutada: true;
};

type ResultadoConciliacao =
  | {
      preparacaoId: string;
      estado: "confirmada";
      importacaoId: string;
      inseridos: number;
      preparacaoConsumida: true;
      gravacaoExecutada: true;
      resultadoDefinitivo: true;
      necessitaConciliacao: false;
      permiteReenvio: false;
    }
  | {
      preparacaoId: string;
      estado:
        | "pendente"
        | "expirada_sem_consumo_visivel";
      resultadoDefinitivo: false;
      necessitaConciliacao: true;
      permiteReenvio: false;
    };

type Finalidade =
  | "preparacao"
  | "confirmacao";

const HOST_PILOTO = "postgres.piloto.example";

// Integracao interna candidata.
// Nenhuma rota HTTP deve chamar estes servicos
// antes da validacao do ambiente de leitura e Auth.

function exigirAmbientePiloto(
  finalidade: Finalidade
): void {

  if (
    process.env.EXCELENCIA_NOTAS_AMBIENTE !== "piloto" ||
    process.env.EXCELENCIA_NOTAS_PILOTO_ENABLED !== "true" ||
    process.env.EXCELENCIA_AUTH_GUARD_ENABLED !== "true" ||
    process.env.EXCELENCIA_IMPORTACOES_NOTAS_PREPARACAO_ENABLED !== "true" ||
    process.env.EXCELENCIA_PILOTO_PG_HOST !== HOST_PILOTO ||
    process.env.EXCELENCIA_PILOTO_PG_DATABASE !== "excelencia5_piloto" ||
    process.env.EXCELENCIA_PILOTO_PG_PORT !== "5432" ||
    process.env.GITHUB_ACTIONS ||
    process.env.GITHUB_RUN_ID ||
    process.env.CI ||
    process.env.EXCELENCIA_NOTAS_TESTE_FICTICIO ||
    process.env.EXCELENCIA_NOTAS_PERSISTENCIA_CI === "true" ||
    process.env.EXCELENCIA_NOTAS_CONFIRMACAO_CI === "true" ||
    process.env.SUPABASE_URL ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_PROJECT_REF ||
    process.env.DATABASE_URL
  ) {
    throw new Error(
      "Servicos de importacao piloto indisponiveis."
    );
  }

  if (
    finalidade === "confirmacao" &&
    process.env.EXCELENCIA_IMPORTACOES_NOTAS_CONFIRMACAO_ENABLED !== "true"
  ) {
    throw new Error(
      "Confirmacao piloto desabilitada."
    );
  }

  const {
    exigirConfiguracaoPiloto,
  } = require(
    "../../../scripts/importacoes/configuracao-postgresql-piloto.cjs"
  ) as {
    exigirConfiguracaoPiloto: (
      env: NodeJS.ProcessEnv,
      finalidade: Finalidade
    ) => unknown;
  };

  exigirConfiguracaoPiloto(
    process.env,
    finalidade
  );
}

export function importacaoPilotoConfigurada(
  finalidade: Finalidade
): boolean {
  try {
    exigirAmbientePiloto(finalidade);
    return true;
  } catch {
    return false;
  }
}

export async function persistirPreparacaoPilotoServidor(
  entrada: EntradaPreparacao
): Promise<ResultadoPreparacao> {

  exigirAmbientePiloto("preparacao");

  const {
    persistirPreparacaoPiloto,
  } = require(
    "../../../scripts/importacoes/gateway-postgresql-notas-piloto.cjs"
  ) as {
    persistirPreparacaoPiloto: (
      entrada: EntradaPreparacao
    ) => Promise<ResultadoPreparacao>;
  };

  return persistirPreparacaoPiloto({
    usuarioId: entrada.usuarioId,
    vinculo: entrada.vinculo,
    chave: entrada.chave,
  });
}

export async function confirmarNotasPilotoServidor(
  entrada: EntradaConfirmacao
): Promise<ResultadoConfirmacao> {

  exigirAmbientePiloto("confirmacao");

  const {
    confirmarNotasPiloto,
  } = require(
    "../../../scripts/importacoes/gateway-postgresql-notas-piloto.cjs"
  ) as {
    confirmarNotasPiloto: (
      entrada: EntradaConfirmacao
    ) => Promise<ResultadoConfirmacao>;
  };

  return confirmarNotasPiloto({
    preparacaoId: entrada.preparacaoId,
    usuarioId: entrada.usuarioId,
    buffer: entrada.buffer,
    lote: entrada.lote,
    chave: entrada.chave,
  });
}

export async function consultarConfirmacaoPilotoServidor(
  entrada: EntradaConsulta
): Promise<ResultadoConciliacao> {

  exigirAmbientePiloto("confirmacao");

  const {
    consultarConfirmacaoPiloto,
  } = require(
    "../../../scripts/importacoes/consultar-confirmacao-piloto.cjs"
  ) as {
    consultarConfirmacaoPiloto: (
      entrada: EntradaConsulta
    ) => Promise<ResultadoConciliacao>;
  };

  return consultarConfirmacaoPiloto({
    preparacaoId: entrada.preparacaoId,
    usuarioId: entrada.usuarioId,
  });
}
