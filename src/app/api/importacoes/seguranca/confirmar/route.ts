import type { NextRequest } from "next/server";

import {
  atenderSegurancaPiloto,
} from "@/lib/supabase/seguranca-piloto-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return atenderSegurancaPiloto(request, "confirmar");
}
