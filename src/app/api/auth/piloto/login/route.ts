import { NextRequest } from "next/server";

import {
  COOKIE_AUTH_PILOTO,
  obterContextoAuthPilotoServidor,
} from "@/lib/supabase/contexto-auth-piloto-servidor";

import {
  ambienteHttpAuthPilotoValido,
  origemPilotoValida,
  respostaAuthPiloto,
  lerCredenciaisPiloto,
  OPCOES_COOKIE_PILOTO,
} from "@/lib/supabase/http-auth-piloto-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Sessao = {
  accessToken: string;
  usuarioId: string;
  expiraEm: number;
};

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

  const credenciais = await lerCredenciaisPiloto(request);

  if (!credenciais) {
    return respostaAuthPiloto(
      { erro: "Credenciais invalidas." }, 400
    );
  }

  const {
    verificarLimiteLoginPiloto,
  } = require(
    "../../../../../../scripts/importacoes/limitar-login-piloto.cjs"
  ) as {
    verificarLimiteLoginPiloto: (
      email: string
    ) => {
      permitido: boolean;
      invalido?: boolean;
      tentarNovamenteEm?: number;
    };
  };

  try {

    const limite = verificarLimiteLoginPiloto(
      credenciais.email
    );

    if (!limite.permitido) {

      if (limite.invalido) {
        return respostaAuthPiloto(
          { erro: "Credenciais invalidas." }, 400
        );
      }

      const resposta = respostaAuthPiloto(
        {
          erro: "Muitas tentativas. Tente novamente mais tarde.",
        },
        429
      );

      resposta.headers.set(
        "Retry-After",
        String(limite.tentarNovamenteEm ?? 300)
      );

      return resposta;
    }

  } catch {

    return respostaAuthPiloto(
      { erro: "Autenticacao temporariamente indisponivel." },
      503
    );

  }

  const {
    iniciarSessaoPiloto,
    encerrarSessaoPiloto,
  } = require(
    "../../../../../../scripts/importacoes/login-auth-piloto.cjs"
  ) as {
    iniciarSessaoPiloto: (
      entrada: {
        email: string;
        senha: string;
      }
    ) => Promise<Sessao | null>;

    encerrarSessaoPiloto: (
      entrada: { accessToken: string }
    ) => Promise<{ encerrada: boolean }>;
  };

  let sessao: Sessao | null = null;

  try {

    sessao = await iniciarSessaoPiloto(credenciais);

    if (!sessao) {
      return respostaAuthPiloto(
        { erro: "Credenciais invalidas ou acesso negado." },
        401
      );
    }

    const contexto = await obterContextoAuthPilotoServidor(
      sessao.accessToken
    );

    if (
      !contexto ||
      contexto.usuarioId !== sessao.usuarioId
    ) {
      await encerrarSessaoPiloto({
        accessToken: sessao.accessToken,
      });

      return respostaAuthPiloto(
        { erro: "Acesso nao autorizado." }, 403
      );
    }

    const maxAge = Math.min(
      900,
      Math.floor(
        (sessao.expiraEm - Date.now()) / 1000
      )
    );

    if (maxAge <= 0) {

      await encerrarSessaoPiloto({
        accessToken: sessao.accessToken,
      });

      return respostaAuthPiloto(
        { erro: "Sessao expirada." }, 401
      );
    }

    const anterior = request.cookies
      .get(COOKIE_AUTH_PILOTO)?.value;

    if (anterior && anterior !== sessao.accessToken) {

      await encerrarSessaoPiloto({
        accessToken: anterior,
      });
    }

    const resposta = respostaAuthPiloto({
      autenticado: true,
      nome: contexto.nome,
      expiraEm: sessao.expiraEm,
    });

    resposta.cookies.set(
      COOKIE_AUTH_PILOTO,
      sessao.accessToken,
      {
        ...OPCOES_COOKIE_PILOTO,
        maxAge,
      }
    );

    return resposta;

  } catch {

    if (sessao) {
      await encerrarSessaoPiloto({
        accessToken: sessao.accessToken,
      }).catch(() => {});
    }

    return respostaAuthPiloto(
      { erro: "Autenticacao temporariamente indisponivel." },
      503
    );
  }
}
