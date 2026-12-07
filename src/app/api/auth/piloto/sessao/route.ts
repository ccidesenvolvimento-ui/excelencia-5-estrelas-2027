import { NextRequest } from "next/server";
import { createHash } from "node:crypto";

import {
  COOKIE_AUTH_PILOTO,
  obterContextoAuthPilotoServidor,
} from "@/lib/supabase/contexto-auth-piloto-servidor";

import {
  ambienteHttpAuthPilotoValido,
  respostaAuthPiloto,
  OPCOES_COOKIE_PILOTO,
} from "@/lib/supabase/http-auth-piloto-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {

  if (!ambienteHttpAuthPilotoValido()) {
    return respostaAuthPiloto(
      { erro: "Servico indisponivel." }, 403
    );
  }

  try {

    const contexto = await obterContextoAuthPilotoServidor(
      request.cookies.get(COOKIE_AUTH_PILOTO)?.value
    );

    if (!contexto) {

      const resposta = respostaAuthPiloto({
        autenticado: false,
      }, 401);

      resposta.cookies.set(COOKIE_AUTH_PILOTO, "", {
        ...OPCOES_COOKIE_PILOTO,
        maxAge: 0,
      });

      return resposta;
    }

    // Identificador pseudonimo e estavel por usuario.
    // Exclusivo para isolamento do armazenamento local.
    // Nao representa credencial nem autoriza operacoes.
    const escopoArmazenamento = createHash("sha256")
      .update(
        "excelencia-2027:piloto:confirmacoes:v2:" +
        contexto.usuarioId,
        "utf8"
      )
      .digest("hex");

    return respostaAuthPiloto({
      autenticado: true,
      escopoArmazenamento,
      nome: contexto.nome,
      administrador: contexto.administrador,
      filiais: contexto.filiais,
      permissoes: contexto.permissoes,
    });

  } catch {

    return respostaAuthPiloto(
      { erro: "Sessao temporariamente indisponivel." },
      503
    );
  }
}
