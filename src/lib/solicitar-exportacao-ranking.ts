import type {
  Periodo
} from "./calculo-ranking";

import type {
  FonteRelatorioEfetivo,
  FiltrosRelatorioEfetivo
} from "./exportar-ranking-efetivo";

export type FormatoRelatorio = "xlsx" | "pdf";

export type SolicitaçãoRelatorio = {
  periodo: Periodo;
  mes: number;
  formato: FormatoRelatorio;
  filtros: FiltrosRelatorioEfetivo;
};

export async function solicitarFonteExportacao(
  base: string,
  pedido: SolicitaçãoRelatorio,
  consultar: typeof fetch = fetch
): Promise<FonteRelatorioEfetivo> {

  if (
    !["mensal","ciclo1","ciclo2","ciclo3","anual"]
      .includes(pedido.periodo) ||
    !Number.isInteger(pedido.mes) ||
    pedido.mes < 0 ||
    pedido.mes > 11 ||
    !["xlsx","pdf"].includes(pedido.formato)
  ) {
    throw new Error("Solicitação de relatório inválida.");
  }

  const parametros = new URLSearchParams({
    mes: String(pedido.mes),
    periodo: pedido.periodo,
    finalidade: "exportar"
  });

  const resposta = await consultar(
    `${base}/api/ranking-efetivo?${parametros}`,
    {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error"
    }
  );

  if (resposta.status === 401) {
    throw new Error(
      "Sua sessão expirou. Entre novamente no sistema."
    );
  }

  if (resposta.status === 403) {
    throw new Error(
      "Você não possui autorização para exportar este relatório."
    );
  }

  if (!resposta.ok) {
    throw new Error(
      "Exportação indisponível no momento."
    );
  }

  const dados: FonteRelatorioEfetivo =
    await resposta.json();

  if (
    !dados ||
    dados.escopo !== "filiais-autorizadas" ||
    dados.rankingOficial !== false ||
    dados.mes !== pedido.mes ||
    !Array.isArray(dados.linhas) ||
    !Array.isArray(dados.filiais) ||
    !Array.isArray(dados.avisos) ||
    dados.linhas.some(l => !l || l.posicao !== null)
  ) {
    throw new Error(
      "Resposta de exportação inconsistente."
    );
  }

  const periodoRecebido =
    "periodo" in dados ? dados.periodo : "mensal";

  if (periodoRecebido !== pedido.periodo) {
    throw new Error(
      "O período recebido não corresponde ao solicitado."
    );
  }

  return dados;
}

export function validarLimiteRelatorio(
  formato: FormatoRelatorio,
  quantidade: number
): void {

  if (
    !["xlsx","pdf"].includes(formato) ||
    !Number.isSafeInteger(quantidade) ||
    quantidade < 0
  ) {
    throw new Error("Quantidade de avaliações inválida.");
  }

  if (quantidade === 0) {
    throw new Error(
      "Nenhuma avaliação disponível para os filtros selecionados."
    );
  }

  // Limites conservadores para geração no navegador.
  // Não representam limites definitivos do programa.

  const limite = formato === "pdf" ? 240 : 1000;

  if (quantidade > limite) {
    throw new Error(
      `O relatório excede ${limite} avaliações. ` +
      "Selecione um segmento ou filial para reduzir a quantidade."
    );
  }
}

export function nomeArquivoRanking(
  pedido: SolicitaçãoRelatorio
): string {

  const referencia = pedido.periodo === "mensal"
    ? String(pedido.mes + 1).padStart(2,"0")
    : pedido.periodo;

  return `previa-excelencia-2027-${referencia}.${pedido.formato}`;
}
