import { connection } from "next/server";
import Rh0034Demo from "./Rh0034Demo";
import Rh0034Operacional from "./Rh0034Operacional";

export default async function Rh0034Page() {

  // A versao demonstrativa nunca habilita
  // funcionalidades operacionais.
  if (
    process.env.NEXT_PUBLIC_DEPLOY_TARGET === "github-pages"
  ) {
    return <Rh0034Demo />;
  }

  // No ambiente Node, avaliar as configuracoes
  // somente durante a requisicao.
  await connection();

  if (process.env.EXCELENCIA_AUTH_GUARD_ENABLED === "true") {
    const classificacaoHabilitada =
      process.env.EXCELENCIA_RH0034_CLASSIFICACAO_VINCULO_LAB === "true" &&
      process.env.EXCELENCIA_RH0034_CLASSIFICACAO_INTEGRACAO_HOMOLOGADA === "true" &&
      process.env.EXCELENCIA_NOTAS_AMBIENTE === "piloto" &&
      process.env.EXCELENCIA_PILOTO_AUTH_HTTP_ENABLED === "true" &&
      process.env.EXCELENCIA_RH0034_HTTP_PILOTO_ENABLED === "true" &&
      process.env.EXCELENCIA_RH0034_CLASSIFICACAO_PREVIA_ENABLED === "true" &&
      process.env.EXCELENCIA_RH0034_CLASSIFICACAO_PERSISTENCIA_LAB === "true" &&
      process.env.EXCELENCIA_RH0034_CLASSIFICACAO_GRAVACAO_HTTP_ENABLED === "true" &&
      process.env.EXCELENCIA_RH0034_CONFIRMACAO_ENABLED === "false";

    return (
      <Rh0034Operacional
        classificacaoHabilitada={classificacaoHabilitada}
      />
    );
  }

  return <Rh0034Demo />;
}
