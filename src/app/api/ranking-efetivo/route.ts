// Consulta autenticada de notas efetivas.
// Escopo limitado pelas politicas RLS.
// Nao atribui posicoes oficiais.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export { GET } from "@/server/api-ranking-efetivo";
