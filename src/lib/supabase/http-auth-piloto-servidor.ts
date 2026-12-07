import "server-only";

import { NextResponse } from "next/server";

export function ambienteHttpAuthPilotoValido(): boolean {
  return (
    process.env.EXCELENCIA_NOTAS_AMBIENTE === "piloto" &&
    process.env.EXCELENCIA_NOTAS_PILOTO_ENABLED === "true" &&
    process.env.EXCELENCIA_AUTH_GUARD_ENABLED === "true" &&
    process.env.EXCELENCIA_PILOTO_AUTH_HTTP_ENABLED === "true" &&
    !process.env.SUPABASE_URL &&
    !process.env.SUPABASE_SERVICE_ROLE_KEY &&
    !process.env.SUPABASE_PROJECT_REF &&
    !process.env.DATABASE_URL &&
    !process.env.CI &&
    !process.env.GITHUB_ACTIONS &&
    !process.env.GITHUB_RUN_ID &&
    !process.env.EXCELENCIA_NOTAS_TESTE_FICTICIO &&
    process.env.EXCELENCIA_NOTAS_PERSISTENCIA_CI !== "true" &&
    process.env.EXCELENCIA_NOTAS_CONFIRMACAO_CI !== "true" &&
    process.env.NODE_TLS_REJECT_UNAUTHORIZED !== "0"
  );
}

export function origemPilotoValida(
  request: Request
): boolean {

  const configurada =
    process.env.EXCELENCIA_PILOTO_APP_ORIGIN;

  if (!configurada) return false;

  try {

    const origem = new URL(configurada);

    if (
      origem.protocol !== "https:" ||
      origem.username ||
      origem.password ||
      configurada !== origem.origin
    ) {
      return false;
    }

    if (
      request.headers.get("origin") !== origem.origin
    ) {
      return false;
    }

    const contexto =
      request.headers.get("sec-fetch-site");

    if (
      contexto !== null &&
      contexto !== "same-origin"
    ) {
      return false;
    }

    return true;

  } catch {
    return false;
  }
}

export function respostaAuthPiloto(
  dados: Record<string, unknown>,
  status = 200
): NextResponse {

  return NextResponse.json(dados, {
    status,
    headers: {
      "Cache-Control": "no-store, private",
      "Pragma": "no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const OPCOES_COOKIE_PILOTO = {
  httpOnly: true,
  secure: true,
  sameSite: "strict" as const,
  path: "/",
};

export async function lerCredenciaisPiloto(
  request: Request
): Promise<{ email: string; senha: string } | null> {

  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();

  if (contentType !== "application/json") return null;

  const limite = 8192;
  const tamanho = request.headers.get("content-length");

  if (
    tamanho !== null &&
    (
      !/^\d+$/.test(tamanho) ||
      Number(tamanho) > limite
    )
  ) {
    return null;
  }

  const reader = request.body?.getReader();

  if (!reader) return null;

  const partes: Uint8Array[] = [];
  let total = 0;

  try {

    while (true) {

      const resultado = await reader.read();

      if (resultado.done) break;

      total += resultado.value.byteLength;

      if (total > limite) {
        await reader.cancel();
        return null;
      }

      partes.push(resultado.value);
    }

    const texto = Buffer.concat(partes).toString("utf8");
    const dados = JSON.parse(texto);

    if (
      !dados ||
      typeof dados !== "object" ||
      Array.isArray(dados) ||
      Object.keys(dados).length !== 2 ||
      typeof dados.email !== "string" ||
      typeof dados.senha !== "string" ||
      dados.email.length > 254 ||
      dados.senha.length === 0 ||
      dados.senha.length > 1024
    ) {
      return null;
    }

    return {
      email: dados.email,
      senha: dados.senha,
    };

  } catch {
    return null;

  } finally {
    reader.releaseLock();
  }
}
