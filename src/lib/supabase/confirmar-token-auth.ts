import type { LinkAuthValidado } from "./validar-link-auth";

type ClienteAuth = {
  auth: {
    verifyOtp: (parametros: {
      token_hash: string;
      type: "invite" | "recovery";
    }) => Promise<{ error: unknown }>;

    getUser: () => Promise<{
      data: { user: { id: string } | null };
      error: unknown;
    }>;
  };
};

export type ResultadoConfirmacao =
  | { ok: true; usuarioId: string }
  | { ok: false; motivo: "link" | "token" | "sessao" | "conexao" };

export async function confirmarTokenAuth(
  cliente: ClienteAuth,
  link: LinkAuthValidado
): Promise<ResultadoConfirmacao> {
  if (!link.ok) {
    return { ok: false, motivo: "link" };
  }

  try {
    const validacao = await cliente.auth.verifyOtp({
      token_hash: link.tokenHash,
      type: link.tipo
    });

    if (validacao.error) {
      return { ok: false, motivo: "token" };
    }

    const identidade = await cliente.auth.getUser();

    if (identidade.error || !identidade.data.user?.id) {
      return { ok: false, motivo: "sessao" };
    }

    return {
      ok: true,
      usuarioId: identidade.data.user.id
    };
  } catch {
    return { ok: false, motivo: "conexao" };
  }
}
