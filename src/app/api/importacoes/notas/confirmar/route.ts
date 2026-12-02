import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// A confirmação das notas ainda NÃO está homologada
// para requisições HTTP.
//
// O bloqueio é incondicional: nenhuma variável de ambiente,
// usuário, cookie ou corpo de requisição pode liberá-lo.
//
// Não importar clientes Supabase ou executar RPC aqui
// até a integração formal da próxima etapa.

function bloqueada() {
  return NextResponse.json(
    {
      erro: "Confirmação de notas desabilitada.",
      podeConfirmar: false,
      gravacaoExecutada: false,
    },
    {
      status: 403,
      headers: {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    }
  );
}

export async function POST() {
  return bloqueada();
}
