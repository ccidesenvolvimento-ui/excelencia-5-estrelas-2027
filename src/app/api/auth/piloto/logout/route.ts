import { NextRequest } from "next/server";

import {
  COOKIE_AUTH_PILOTO,
} from "@/lib/supabase/contexto-auth-piloto-servidor";

import {
  ambienteHttpAuthPilotoValido,
  origemPilotoValida,
  respostaAuthPiloto,
  OPCOES_COOKIE_PILOTO,
} from "@/lib/supabase/http-auth-piloto-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {

  if (!ambienteHttpAuthPilotoValido()) {
    return respostaAuthPiloto(
      { erro: "Servico indisponivel." }, 403
    );
  }

  if (!origemPilotoValida(request)) {
    return respostaAuthPiloto(
      { erro: "Origem nao autorizada." }, 403
    );
  }

  const accessToken = request.cookies
    .get(COOKIE_AUTH_PILOTO)?.value;

  let revogacaoConfirmada = false;

  try {

    if (accessToken) {

      const { encerrarSessaoPiloto } = require(
        "../../../../../../scripts/importacoes/login-auth-piloto.cjs"
      ) as {
        encerrarSessaoPiloto: (
          entrada: { accessToken: string }
        ) => Promise<{ encerrada: boolean }>;
      };

      const resultado = await encerrarSessaoPiloto({
        accessToken,
      });

      revogacaoConfirmada = resultado.encerrada;
    }

    const resposta = respostaAuthPiloto({
      autenticado: false,
      revogacaoConfirmada,
    });

    resposta.cookies.set(COOKIE_AUTH_PILOTO, "", {
      ...OPCOES_COOKIE_PILOTO,
      maxAge: 0,
    });

    return resposta;

  } catch {

    const resposta = respostaAuthPiloto({
      autenticado: false,
      revogacaoConfirmada: false,
      erro: "Revogacao remota nao confirmada.",
    }, 503);

    resposta.cookies.set(COOKIE_AUTH_PILOTO, "", {
      ...OPCOES_COOKIE_PILOTO,
      maxAge: 0,
    });

    return resposta;
  }
}
