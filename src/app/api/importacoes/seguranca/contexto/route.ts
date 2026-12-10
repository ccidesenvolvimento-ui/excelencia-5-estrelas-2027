import type { NextRequest } from "next/server";

import {
  atenderSegurancaPiloto,
} from "@/lib/supabase/seguranca-piloto-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return atenderSegurancaPiloto(request, "contexto");
}
