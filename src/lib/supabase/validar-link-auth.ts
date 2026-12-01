export type LinkAuthValidado =
  | { ok: true; tipo: "invite" | "recovery"; tokenHash: string }
  | { ok: false; motivo: string };

export function validarLinkAuth(endereco: string): LinkAuthValidado {
  let url: URL;
  try {
    url = new URL(endereco);
  } catch {
    return { ok: false, motivo: "URL inválida" };
  }

  if (url.pathname !== "/auth/confirm") {
    return { ok: false, motivo: "Rota inválida" };
  }

  if (url.hash) {
    return { ok: false, motivo: "Formato de link não suportado" };
  }

  const parametros = [...url.searchParams.keys()];
  if (parametros.some(p => p !== "type" && p !== "token_hash")) {
    return { ok: false, motivo: "Parâmetros inesperados" };
  }

  const tipos = url.searchParams.getAll("type");
  const tokens = url.searchParams.getAll("token_hash");

  if (tipos.length !== 1 || tokens.length !== 1) {
    return { ok: false, motivo: "Parâmetros ausentes ou duplicados" };
  }

  const tipo = tipos[0];
  const tokenHash = tokens[0];

  if (tipo !== "invite" && tipo !== "recovery") {
    return { ok: false, motivo: "Tipo não autorizado" };
  }

  if (!tokenHash || tokenHash.length > 2048 || tokenHash.trim() !== tokenHash) {
    return { ok: false, motivo: "Token inválido" };
  }

  return { ok: true, tipo, tokenHash };
}
