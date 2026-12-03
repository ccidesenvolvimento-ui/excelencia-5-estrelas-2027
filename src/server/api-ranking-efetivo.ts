/** API Node opt-in: prévia de notas efetivas limitada ao escopo RLS. */
import "server-only";
import { categorias, type Categoria } from "@/lib/calculo-ranking";
import { gerarIndicadoresEfetivos } from "@/lib/indicadores-ranking-efetivo";
import { consolidarRankingEfetivo } from "@/lib/consolidacao-ranking-efetivo";
import { periodos, type Periodo } from "@/lib/calculo-ranking";

import type { NextRequest } from "next/server";
import { consultarBaseRankingEfetivo } from "./consulta-ranking-efetivo";
import { projetarPreviaEfetiva } from "@/lib/projecao-ranking-efetivo";
import { diagnosticarProntidao } from "@/lib/diagnostico-prontidao-ranking";
import { conciliarSeguranca } from "@/lib/conciliacao-seguranca";
import { montarMatrizBloqueios } from "@/lib/matriz-bloqueios-homologacao";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const HEADERS={"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"};
function resposta(body:unknown,status=200){return Response.json(body,{status,headers:HEADERS})}
export async function GET(request:NextRequest){
 if(process.env.EXCELENCIA_AUTH_GUARD_ENABLED!=="true"
  ||process.env.EXCELENCIA_RANKING_PREVIA_ENABLED!=="true")return resposta({erro:"Prévia indisponível."},503);

 const finalidades =
  request.nextUrl.searchParams.getAll("finalidade");

 if(finalidades.length > 1){
  return resposta({erro:"Finalidade inválida."},422);
 }

 const finalidade = finalidades[0] ?? "visualizar";

 if(finalidade !== "visualizar" &&
    finalidade !== "exportar" &&
    finalidade !== "indicadores"){
  return resposta({erro:"Finalidade inválida."},422);
 }

 const periodoRaw =
  request.nextUrl.searchParams.get("periodo") ?? "mensal";

 if (!periodos.some(p => p.id === periodoRaw)) {
  return resposta({erro:"Período inválido."},422);
 }

 const periodo = periodoRaw as Periodo;

 const raw=request.nextUrl.searchParams.get("mes")??"9";
 if(!/^(?:[0-9]|10|11)$/.test(raw))return resposta({erro:"Mês inválido."},422);

 const categoriaFiltro =
  request.nextUrl.searchParams.get("categoria");

 const filialFiltro =
  request.nextUrl.searchParams.get("filial");

 if(finalidade === "indicadores"){

  if(
   process.env.EXCELENCIA_INDICADORES_ENABLED !== "true"
  ){
   return resposta(
    {erro:"Indicadores indisponíveis."},
    503
   );
  }

  if(
   request.nextUrl.searchParams.getAll("categoria").length > 1 ||
   request.nextUrl.searchParams.getAll("filial").length > 1 ||
   (
    categoriaFiltro !== null &&
    !categorias.includes(categoriaFiltro as Categoria)
   ) ||
   (
    filialFiltro !== null &&
    (!filialFiltro || filialFiltro.length > 100)
   )
  ){
   return resposta(
    {erro:"Filtros inválidos."},
    422
   );
  }
 }

 if(
  finalidade === "exportar" &&
  process.env.EXCELENCIA_RANKING_EXPORTACAO_ENABLED !== "true"
 ){
  return resposta(
   {erro:"Exportação indisponível."},
   503
  );
 }

 try{
  const base=await consultarBaseRankingEfetivo(finalidade);
  const mes=Number(raw);

  if(finalidade === "indicadores"){

   if(!Array.isArray(base.filiais)){
    throw new Error("Escopo nominal indisponível");
   }

   if(
    filialFiltro !== null &&
    !base.filiais.some(f=>f.id===filialFiltro)
   ){
    return resposta(
     {erro:"Filial indisponível."},
     403
    );
   }

   const dados = gerarIndicadoresEfetivos(
    base,
    periodo,
    mes,
    {
     categoria:
      (categoriaFiltro as Categoria | null) ?? undefined,
     filialId:filialFiltro ?? undefined
    }
   );

   // Lista explicita dos campos permitidos.
   // Nao devolver a base original, linhas,
   // notas, diagnosticos nominais ou IDs de pessoas.

   return resposta({
    escopo:dados.escopo,
    rankingOficial:false,
    periodo:dados.periodo,
    mes:dados.mes,
    filtros:dados.filtros,
    resumo:dados.resumo,
    segmentos:dados.segmentos,
    evolucaoMensal:dados.evolucaoMensal,

    filiais:base.filiais.map(f=>({
     id:f.id,
     nome:f.nome
    })),

    avisos:[
     "Indicadores provisórios das filiais autorizadas.",
     "A evolução mensal não acompanha os filtros da tela.",
     "Avaliações inelegíveis completas participam das médias.",
     "Regras históricas de RH e Segurança ainda em homologação."
    ]
   });
  }


  // A consulta autenticada e o escopo RLS
  // continuam obrigatorios para todos os periodos.
  if (periodo !== "mensal") {
   return resposta(
    consolidarRankingEfetivo(base, periodo, mes)
   );
  }

  const competencia=`2027-${String(mes+1).padStart(2,"0")}-01`;
  const diagnostico=diagnosticarProntidao(base,competencia);
  const seguranca=conciliarSeguranca(base,competencia);
  return resposta({...projetarPreviaEfetiva(base,mes),diagnostico,seguranca,
   matriz:montarMatrizBloqueios(diagnostico,seguranca)});
 }catch(erro){
  // Mensagens internas de banco, autenticação e RLS não são expostas ao cliente.
  if(erro instanceof Error&&erro.message==="Sessão não autenticada")return resposta({erro:"Autenticação necessária."},401);
  if (
   erro instanceof Error &&
   erro.message === "Acesso ao ranking não autorizado"
  ) {
   return resposta(
    {erro:"Acesso ao ranking não autorizado."},
    403
   );
  }
  if(
   erro instanceof Error &&
   erro.message==="Exportação do ranking não autorizada"
  ){
   return resposta({erro:"Exportação não autorizada."},403);
  }

  return resposta({erro:"Não foi possível consultar a prévia."},503);
 }
}
