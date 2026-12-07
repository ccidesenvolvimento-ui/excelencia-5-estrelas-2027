import "server-only";

import type { NextRequest } from "next/server";

import {
  ambienteAuthPilotoSelecionado,
  COOKIE_AUTH_PILOTO,
  obterContextoAuthPilotoServidor,
} from "./contexto-auth-piloto-servidor";

import {
  ambienteHttpAuthPilotoValido,
  origemPilotoValida,
} from "./http-auth-piloto-servidor";

import type {
  ContextoCorporativo,
} from "./autorizacao-servidor";

import {
  criarClienteAutenticadoServidor,
  verificarUsuarioSupabase,
} from "./sessao-servidor";

type Cliente = Awaited<
  ReturnType<typeof criarClienteAutenticadoServidor>
>;

type ContextoImportacao = {
  usuarioId: string;
  contexto: ContextoCorporativo;
};

export function requisicaoNotasPilotoAutorizada(
  request: NextRequest
): boolean {

  if (!ambienteAuthPilotoSelecionado()) {
    return true;
  }

  return (
    ambienteHttpAuthPilotoValido() &&
    origemPilotoValida(request) &&
    process.env.EXCELENCIA_NOTAS_HTTP_PILOTO_ENABLED === "true"
  );
}

export async function identidadeImportacaoNotas(
  request: NextRequest
): Promise<{ id: string } | null> {

  if (!ambienteAuthPilotoSelecionado()) {
    return verificarUsuarioSupabase();
  }

  if (!requisicaoNotasPilotoAutorizada(request)) {
    return null;
  }

  const contexto = await obterContextoAuthPilotoServidor(
    request.cookies.get(COOKIE_AUTH_PILOTO)?.value
  );

  if (!contexto) return null;

  return { id: contexto.usuarioId };
}

export async function executarConsultaImportacao<T>(
  entrada: ContextoImportacao,
  executar: (cliente: Cliente) => Promise<T>
): Promise<T> {

  if (
    entrada.usuarioId !== entrada.contexto.usuarioId ||
    entrada.contexto.filiais.length === 0
  ) {
    throw new Error("Contexto de importacao invalido.");
  }

  if (!ambienteAuthPilotoSelecionado()) {

    const cliente =
      await criarClienteAutenticadoServidor();

    return executar(cliente);
  }

  if (
    !ambienteHttpAuthPilotoValido() ||
    process.env.EXCELENCIA_NOTAS_HTTP_PILOTO_ENABLED !== "true" ||
    !entrada.contexto.permissoes.includes(
      "Importações:Visualizar"
    )
  ) {
    throw new Error("Leitura de importacao nao autorizada.");
  }

  const { executarLeituraPiloto } = require(
    "../../../scripts/importacoes/transacao-leitura-piloto.cjs"
  ) as {
    executarLeituraPiloto: (
      argumentos: {
        usuarioId: string;
        executar: (cliente: Cliente) => Promise<T>;
      }
    ) => Promise<T>;
  };

  // O adaptador implementa somente as consultas
  // explicitamente permitidas no cliente piloto.
  // Nao utiliza cliente Supabase corporativo.

  return executarLeituraPiloto({
    usuarioId: entrada.usuarioId,
    executar,
  });
}
