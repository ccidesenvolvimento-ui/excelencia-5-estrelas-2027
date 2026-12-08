import { type NextRequest } from "next/server";

import {
  executarRh0034HttpPiloto,
} from "@/server/rh0034-http-piloto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest
) {
  return executarRh0034HttpPiloto(
    request,
    "conciliar"
  );
}
