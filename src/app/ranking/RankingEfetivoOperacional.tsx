"use client";

import {
  useEffect,
  useMemo,
  useState
, useRef } from "react";

import {
  Cabecalho,
  BlocoTitulo
} from "@/components/Elementos";

import {
  categorias,
  estrelas,
  meses,
  rotuloEstrela,
  formatarNota
} from "@/lib/calculo-ranking";

import type {
  PreviaRanking
} from "@/lib/projecao-ranking-efetivo";

import {
  periodos,
  mesesPeriodo,
  type Periodo
} from "@/lib/calculo-ranking";

import type {
  ConsolidacaoRanking
} from "@/lib/consolidacao-ranking-efetivo";

type RespostaRanking = PreviaRanking | ConsolidacaoRanking;

import {
  nomeFilialRanking,
  rotuloFiltroFilial
} from "@/lib/identificacao-filiais-ranking";

import {
  solicitarFonteExportacao,
  validarLimiteRelatorio,
  nomeArquivoRanking,
  type FormatoRelatorio,
  type SolicitaçãoRelatorio
} from "@/lib/solicitar-exportacao-ranking";

type Ordem = "maior" | "menor";

export default function RankingEfetivoOperacional() {

  const [exportando, setExportando] =
    useState<FormatoRelatorio | null>(null);

  const [avisoExportacao, setAvisoExportacao] =
    useState("");

  const travaExportacao = useRef(false);

  const exportacaoHabilitada =
    process.env.NEXT_PUBLIC_EXCELENCIA_RANKING_EXPORTACAO_ENABLED
      === "true";

  const [periodo, setPeriodo] =
    useState<Periodo>("mensal");

  const [mes, setMes] = useState(0);
  const [categoria, setCategoria] = useState("");
  const [filial, setFilial] = useState("");
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<Ordem>("maior");

  const [dados, setDados] =
    useState<RespostaRanking | null>(null);

  const [carregando, setCarregando] =
    useState(true);

  const [erro, setErro] = useState("");

  const [tentativa, setTentativa] = useState(0);

  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

  useEffect(() => {

    let cancelado = false;
    const controlador = new AbortController();

    async function consultar() {

      try {

        const resposta = await fetch(
          `${base}/api/ranking-efetivo?mes=${mes}&periodo=${periodo}`,
          {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
            signal: controlador.signal
          }
        );

        if (resposta.status === 401) {
          throw new Error(
            "Sessão inválida. Acesse novamente o sistema."
          );
        }

        if (resposta.status === 403) {
          throw new Error(
            "Sua conta não possui autorização para consultar o ranking."
          );
        }

        if (!resposta.ok) {
          throw new Error(
            "A consulta das avaliações está indisponível."
          );
        }

        const previa: RespostaRanking = await resposta.json();

        if (
          !previa ||
          previa.rankingOficial !== false ||
          previa.escopo !== "filiais-autorizadas" ||
          previa.mes !== mes ||
          (
            periodo === "mensal"
              ? "periodo" in previa
              : !("periodo" in previa) ||
                previa.periodo !== periodo
          ) ||

          !Array.isArray(previa.linhas) ||
          !Array.isArray(previa.avisos) ||
          previa.linhas.some(l =>
            l.posicao !== null ||
            typeof l.id !== "string" ||
            typeof l.nome !== "string" ||
            typeof l.matricula !== "string" ||
            typeof l.filialId !== "string" ||
            !categorias.includes(l.categoria) ||
            (
              "competencias" in l
                ? periodo === "mensal" ||
                  l.periodo !== periodo ||
                  !Array.isArray(l.competencias) ||
                  !l.mediasPilares ||
                  l.mesesEsperados !==
                    mesesPeriodo(l.categoria, periodo, mes).length ||
                  l.competencias.length !== l.mesesEsperados ||
                  l.competencias.some((c, i) =>
                    c.mes !==
                      mesesPeriodo(l.categoria, periodo, mes)[i] ||
                    c.competencia !==
                      `2027-${String(c.mes + 1).padStart(2, "0")}-01` ||
                    !c.notas ||
                    (
                      c.score !== null &&
                      (
                        !Number.isFinite(c.score) ||
                        c.score < 0 ||
                        c.score > 100
                      )
                    )
                  )
                : periodo !== "mensal" ||
                  l.competencia !==
                    `2027-${String(mes + 1).padStart(2, "0")}-01` ||
                  !l.notas
            ) ||
            !Array.isArray(l.faltantes) ||
            !["Elegível", "Inelegível", "Pendente"]
              .includes(l.status) ||
            (
              l.score !== null &&
              (
                !Number.isFinite(l.score) ||
                l.score < 0 ||
                l.score > 100
              )
            )
          )
        ) {
          throw new Error(
            "Resposta incompatível com a prévia autorizada."
          );
        }

        if (!cancelado) {
          setDados(previa);
          setErro("");
          setCarregando(false);
        }

      } catch (e) {

        if (!cancelado) {
          setDados(null);
          setErro(
            e instanceof Error
              ? e.message
              : "Não foi possível consultar as avaliações."
          );
          setCarregando(false);
        }
      }
    }

    void consultar();

    return () => {
      cancelado = true;
      controlador.abort();
    };

  }, [mes, periodo, base, tentativa]);

  const filiais = useMemo(() => {

    const linhas = dados?.linhas ?? [];

    return [...new Set(
      linhas
        .filter(l => !categoria || l.categoria === categoria)
        .map(l => l.filialId)
    )].sort((a, b) =>
      nomeFilialRanking(dados?.filiais, a)
        .localeCompare(
          nomeFilialRanking(dados?.filiais, b),
          "pt-BR"
        ) ||
      a.localeCompare(b)
    );

  }, [dados, categoria]);

  const linhasVisiveis = useMemo(() => {

    const termo = busca.trim().toLocaleLowerCase("pt-BR");

    return (dados?.linhas ?? [])
      .filter(l =>
        (!categoria || l.categoria === categoria) &&
        (!filial || l.filialId === filial) &&
        `${l.nome} ${l.matricula}`
          .toLocaleLowerCase("pt-BR")
          .includes(termo)
      )
      .sort((a, b) => {

        // Ausencia de score nunca equivale a zero.
        // Registros incompletos ficam ao final.
        if (a.score === null && b.score !== null) return 1;
        if (b.score === null && a.score !== null) return -1;

        const diferenca = ordem === "menor"
          ? (a.score ?? 0) - (b.score ?? 0)
          : (b.score ?? 0) - (a.score ?? 0);

        return diferenca ||
          a.nome.localeCompare(b.nome, "pt-BR") ||
          a.id.localeCompare(b.id);
      });

  }, [dados, categoria, filial, busca, ordem]);

  const completos = linhasVisiveis.filter(
    l => l.score !== null
  ).length;

  const pendentes = linhasVisiveis.filter(
    l => l.status === "Pendente"
  ).length;

  const inelegiveis = linhasVisiveis.filter(
    l => l.status === "Inelegível"
  ).length;

  const nomePeriodo =
    periodos.find(p => p.id === periodo)?.nome ?? "";

  const colunasAnuais =
    categoria === "Sucro"
      ? [2,3,4,5,6,7,8,9,10]
      : Array.from({length:12}, (_, i) => i);

  async function exportar(
    formato: FormatoRelatorio
  ) {

    if (
      !exportacaoHabilitada ||
      travaExportacao.current ||
      !dados ||
      carregando
    ) return;

    travaExportacao.current = true;

    setExportando(formato);
    setAvisoExportacao("");

    try {

      // Captura os filtros do momento da solicitacao.
      // Nao reutiliza a resposta de visualizacao.

      const pedido: SolicitaçãoRelatorio = {
        formato,
        periodo,
        mes,
        filtros: {
          categoria: categorias.find(
            c => c === categoria
          ),
          filialId: filial || undefined,
          busca,
          ordem
        }
      };

      const fonte =
        await solicitarFonteExportacao(
          base,
          pedido
        );

      const gerador =
        await import("@/lib/exportar-ranking-efetivo");

      const documento =
        gerador.prepararRelatorioEfetivo(
          fonte,
          pedido.filtros
        );

      validarLimiteRelatorio(
        formato,
        documento.linhas.length
      );

      const { baixarArquivo } =
        await import("@/lib/exportar-previa-efetiva");

      const blob = formato === "xlsx"

        ? new Blob([
            await gerador.criarXlsxRankingEfetivo(
              fonte,
              pedido.filtros
            ) as BlobPart
          ],{
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          })

        : gerador.criarPdfRankingEfetivo(
            fonte,
            pedido.filtros
          );

      baixarArquivo(
        blob,
        nomeArquivoRanking(pedido)
      );

      setAvisoExportacao(
        "Relatório gerado. Download solicitado ao navegador."
      );

    } catch (erro) {

      setAvisoExportacao(
        erro instanceof Error
          ? erro.message
          : "Não foi possível gerar o relatório."
      );

    } finally {

      travaExportacao.current = false;
      setExportando(null);
    }
  }

  function alterarPeriodo(novoPeriodo: Periodo) {

    if (novoPeriodo === periodo) return;

    setDados(null);
    setErro("");
    setCarregando(true);
    setFilial("");
    setPeriodo(novoPeriodo);
  }

  function alterarMes(novoMes: number) {

    if (novoMes === mes) return;

    setDados(null);
    setErro("");
    setCarregando(true);
    setFilial("");
    setMes(novoMes);
  }

  function recarregar() {
    setDados(null);
    setErro("");
    setCarregando(true);
    setFilial("");
    setTentativa(t => t + 1);
  }

  return <>
    {avisoExportacao &&
      <div role="status" aria-live="polite"
        className="bloco-info">
        {avisoExportacao}
      </div>
    }


    <Cabecalho
      tag="DESEMPENHO OPERACIONAL / RANKINGS"
      titulo="Ranking de Excelência"
      descricao="Consulte as avaliações efetivas dos cinco pilares nas filiais autorizadas."
    />

    <div className="bloco-info">
      <strong>
        Prévia operacional — classificação não oficial
      </strong>

      <p>
        Scores calculados com as notas efetivas.
        Posições oficiais e premiações permanecem
        indisponíveis até a homologação das regras.
      </p>
    </div>

    <div className="controles no-print ranking-fase3-filtros">

      <div className="campo">

        <label htmlFor="efetivo-periodo">
          Período
        </label>

        <select
          id="efetivo-periodo"
          value={periodo}
          onChange={e =>
            alterarPeriodo(e.target.value as Periodo)
          }
        >
          {periodos.map(p =>
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          )}
        </select>

      </div>

      <div className="campo">

        <label htmlFor="efetivo-mes">
          Competência
        </label>

        <select
          id="efetivo-mes"
          disabled={periodo !== "mensal"}
          value={mes}
          onChange={e => alterarMes(Number(e.target.value))}
        >
          {meses.map((m, i) =>
            <option key={m} value={i}>{m}/2027</option>
          )}
        </select>

      </div>

      <div className="campo">

        <label htmlFor="efetivo-segmento">
          Segmento
        </label>

        <select
          id="efetivo-segmento"
          value={categoria}
          onChange={e => {
            setCategoria(e.target.value);
            setFilial("");
          }}
        >
          <option value="">Todos os segmentos</option>

          {categorias.map(c =>
            <option key={c} value={c}>{c}</option>
          )}
        </select>

      </div>

      <div className="campo">

        <label htmlFor="efetivo-filial">
          Filial
        </label>

        <select
          id="efetivo-filial"
          value={filial}
          disabled={carregando || !dados}
          onChange={e => setFilial(e.target.value)}
        >
          <option value="">Todas as autorizadas</option>

          {filiais.map(f =>
            <option key={f} value={f}>
              {rotuloFiltroFilial(dados?.filiais ?? [], f)}
            </option>
          )}
        </select>

      </div>

      <div className="campo">

        <label htmlFor="efetivo-ordem">
          Ordenação
        </label>

        <select
          id="efetivo-ordem"
          value={ordem}
          onChange={e =>
            setOrdem(e.target.value as Ordem)
          }
        >
          <option value="maior">Maior score primeiro</option>
          <option value="menor">Menor score primeiro</option>
        </select>

      </div>

      <div className="campo">

        <label htmlFor="efetivo-busca">
          Colaborador
        </label>

        <input
          id="efetivo-busca"
          type="search"
          placeholder="Nome ou matrícula"
          value={busca}
          onChange={e => setBusca(e.target.value)}
        />

      </div>

    </div>

    {carregando && (
      <section className="painel" role="status">
        Consultando avaliações autorizadas...
      </section>
    )}

    {erro && (
      <section className="painel" role="alert">

        <strong>Consulta indisponível</strong>
        <p>{erro}</p>

        <button
          type="button"
          className="botao botao-secundario"
          onClick={recarregar}
        >
          Tentar novamente
        </button>

      </section>
    )}

    {dados && !carregando && !erro && <>

      <div className="mod-grid-estatisticas ranking-fase3-resumo">

        <div className="mod-estatistica">
          <small>Participantes visíveis</small>
          <strong>{linhasVisiveis.length}</strong>
          <span>Conforme os filtros atuais</span>
        </div>

        <div className="mod-estatistica verde">
          <small>Scores calculados</small>
          <strong>{completos}</strong>
          <span>Com notas completas</span>
        </div>

        <div className="mod-estatistica vermelho">
          <small>Inelegíveis provisórios</small>
          <strong>{inelegiveis}</strong>
          <span>Sem classificação oficial</span>
        </div>

        <div className="mod-estatistica amarelo">
          <small>Pendentes</small>
          <strong>{pendentes}</strong>
          <span>Avaliações incompletas</span>
        </div>

      </div>

      <section className="painel ranking-fase3-painel">

        <BlocoTitulo
          superior="AVALIAÇÕES EFETIVAS / 2027"
          titulo={categoria || "Todos os segmentos"}
          descricao={
            periodo === "mensal"
              ? `${meses[mes]}/2027 · Filiais autorizadas`
              : `${nomePeriodo}/2027 · Filiais autorizadas`
          }
        />

        {periodo !== "mensal" &&
          <p className="nota-rodape">
            Consolidação provisória. Competências incompletas
            permanecem pendentes. O Sucro possui calendário
            específico de março a novembro.
          </p>
        }

        <div className="tabela-scroll ranking-fase3-rolagem">

          <table className="tabela ranking-fase3-tabela">

            <thead>
              <tr>
                <th>Pos.</th>
                <th>Colaborador / Filial</th>
                <th>Segmento</th>
                <th>Situação provisória</th>

                {periodo === "anual"
                  ? colunasAnuais.map(i =>
                      <th key={i}>{meses[i]}</th>
                    )
                  : estrelas.map(e =>
                      <th key={e}>
                        {rotuloEstrela(
                          e,
                          categorias.find(c => c === categoria) ?? null
                        )}
                      </th>
                    )
                }

                {periodo !== "mensal" &&
                  <th>Competências completas</th>
                }

                <th>Score</th>

              </tr>
            </thead>

            <tbody>

              {linhasVisiveis.map(l => (

                <tr key={l.id}>

                  <td>—</td>

                  <td>
                    <strong>{l.nome}</strong>
                    <br/>
                    <small>{l.matricula}</small>
                    <br/>
                    <small className="texto-muted">
                      {nomeFilialRanking(dados?.filiais, l.filialId)}
                    </small>
                  </td>

                  <td>{l.categoria}</td>

                  <td>
                    {l.status === "Pendente"
                      ? "Pendente"
                      : `${l.status} (provisório)`}
                  </td>

                  {periodo === "anual" &&
                    "competencias" in l
                    ? colunasAnuais.map(i => {

                        const competencia =
                          l.competencias.find(c => c.mes === i);

                        return <td key={i}>
                          {!competencia
                            ? "N/A"
                            : formatarNota(competencia.score)}
                        </td>;
                      })
                    : estrelas.map(e => {

                        if ("competencias" in l) {

                          const media = l.mediasPilares[e];

                          const ajustadas =
                            l.competencias.filter(
                              c => c.notas[e]?.ajustada
                            ).length;

                          return <td
                            key={e}
                            title={ajustadas
                              ? `${ajustadas} competência(s) com ajuste`
                              : undefined}
                          >
                            {formatarNota(media)}
                            {ajustadas ? " *" : ""}
                          </td>;
                        }

                        const nota = l.notas[e];

                        return <td
                          key={e}
                          title={nota?.ajustada
                            ? `Nota original: ${formatarNota(nota.original)}`
                            : undefined}
                        >
                          {formatarNota(nota?.efetiva)}
                          {nota?.ajustada ? " *" : ""}
                        </td>;
                      })
                  }

                  {"competencias" in l &&
                    <td>
                      {l.mesesCompletos}/{l.mesesEsperados}
                    </td>
                  }

                  <td>
                    <strong>
                      {l.score === null
                        ? "Sem dados"
                        : formatarNota(l.score)}
                    </strong>
                  </td>

                </tr>

              ))}

              {!linhasVisiveis.length && (
                <tr>
                  <td colSpan={
                    periodo === "anual"
                      ? 6 + colunasAnuais.length
                      : periodo === "mensal" ? 10 : 11
                  } className="mod-vazio">
                    Nenhuma avaliação encontrada para os filtros.
                  </td>
                </tr>
              )}

            </tbody>

          </table>

        </div>

        <p className="nota-rodape">
          {periodo === "mensal"
            ? "* Nota efetiva ajustada. A nota original permanece preservada."
            : periodo === "anual"
              ? "Notas mensais efetivas. N/A indica mês fora do calendário do segmento."
              : "* Média de notas efetivas com ajuste em uma ou mais competências."
          }
          {" "}Scores ausentes não são tratados como zero.
          A ordenação não representa posição oficial.
        </p>

      </section>

      <details className="painel">
        <summary>Limitações e avisos de homologação</summary>

        <ul>
          {dados.avisos.map((aviso, i) =>
            <li key={i}>{aviso}</li>
          )}
        </ul>

      </details>

      <section className="painel">

        <BlocoTitulo
          superior="RELATÓRIOS"
          titulo="Exportação das avaliações"
          descricao="Exportações operacionais ainda em homologação."
        />

        <div className="ajustes-filtros">

          <button type="button" className="botao botao-secundario"
          disabled={
            !exportacaoHabilitada ||
            !dados ||
            carregando ||
            exportando !== null
          }
          onClick={() => void exportar("xlsx")}
        >
          {exportando === "xlsx"
            ? "Gerando..."
            : "Exportar Excel"}
        </button>

          <button type="button" className="botao botao-secundario"
          disabled={
            !exportacaoHabilitada ||
            !dados ||
            carregando ||
            exportando !== null
          }
          onClick={() => void exportar("pdf")}
        >
          {exportando === "pdf"
            ? "Gerando..."
            : "Exportar PDF"}
        </button>

        </div>

      </section>

    </>}

  </>;
}
