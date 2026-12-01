// Template exclusivo para instalacao temporaria em Next.js Node.
// Destino futuro: src/app/api/corporativo/colaboradores/route.ts.
// Nao instalar na exportacao estatica do GitHub Pages.
// A autorizacao tambem deve ser validada pelo handler e pelo RLS.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export { GET } from "@/server/rota-colaboradores-corporativo";
