"use client";

import { useState, type FormEvent } from "react";
import { BlocoTitulo } from "@/components/Elementos";

const LIMITE_BYTES = 15 * 1024 * 1024;
const TIPO_XLSX =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

type ErroLinha = {
  linha: number;
  problemas: string[];
};

type Classificacao = {
  analisados: number;
  naoParticipantes: number;
  categoriaTruckToco: number;
  categoriaOperadores: number;
  pendentes: number;
  gravacaoAutorizada: false;
};

type Comparacao = {
  inclusoesConfirmadas: number;
  inclusoesPotenciais: number;
  atualizacoes: number;
  semAlteracoes: number;
  bloqueados: number;
  conflitosManuais: number;
  classificacoesManuaisCompativeis: number;
  coberturaGlobalVerificada: false;
  comparacaoConclusiva: boolean;
  erros: ErroLinha[];
};

type Resultado = {
  aba: string;
  totalAnalisado: number;
  linhasValidas: number;
  linhasComErro: number;
  erros: ErroLinha[];
  linhasRepetidasConsolidadas: number;
  colaboradoresComDivergencia: number;
  classificacao: Classificacao;
  comparacao: Comparacao;
};

export default function PreviaRh0034() {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [aceitou, setAceitou] = useState(false);
  const [concluido, setConcluido] = useState<{
    importacaoId: string;
    inseridos: number;
    atualizados: number;
    inalterados: number;
  } | null>(null);

  // Exibicao opt-in. O backend possui bloqueio independente.
  const confirmacaoDisponivel =
    process.env.NEXT_PUBLIC_RH0034_CONFIRMACAO_ENABLED === "true";

  const podeSolicitarConfirmacao =
    confirmacaoDisponivel &&
    !!arquivo &&
    !!resultado &&
    resultado.linhasValidas > 0 &&
    resultado.linhasComErro === 0 &&
    resultado.erros.length === 0 &&
    resultado.comparacao.bloqueados === 0 &&
    resultado.comparacao.conflitosManuais === 0 &&
    !carregando &&
    !confirmando &&
    !concluido;

  async function analisar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();

    if (!arquivo || carregando) return;

    setErro("");
    setResultado(null);
    setAceitou(false);
    setConcluido(null);

    if (
      !arquivo.name.toLowerCase().endsWith(".xlsx") ||
      arquivo.size === 0 ||
      arquivo.size > LIMITE_BYTES
    ) {
      setErro("Selecione um XLSX não vazio de até 15 MB.");
      return;
    }

    setCarregando(true);

    try {
      const resposta = await fetch("/api/rh0034/previa", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          "Content-Type": TIPO_XLSX,
        },
        body: arquivo,
      });

      if (!resposta.ok) {
        if (resposta.status === 401) {
          throw new Error("Faça login novamente para continuar.");
        }

        if (resposta.status === 403) {
          throw new Error(
            "Somente administradores autorizados podem analisar a RH0034."
          );
        }

        throw new Error(
          "Não foi possível analisar o arquivo. Confira sua estrutura."
        );
      }

      const dados: unknown = await resposta.json();

      if (!dados || typeof dados !== "object") {
        throw new Error("Resposta inválida do servidor.");
      }

      const previa = dados as Partial<Resultado> & {
        podeConfirmar?: unknown;
        gravacaoExecutada?: unknown;
      };

      if (
        typeof previa.aba !== "string" ||
        !Number.isSafeInteger(previa.totalAnalisado) ||
        !Number.isSafeInteger(previa.linhasValidas) ||
        !Number.isSafeInteger(previa.linhasComErro) ||
        !Array.isArray(previa.erros) ||
        previa.podeConfirmar !== false ||
        previa.gravacaoExecutada !== false
      ) {
        throw new Error("Prévia incompleta ou inválida.");
      }

      const c = previa.classificacao;

      if (
        !c ||
        !Number.isSafeInteger(c.analisados) ||
        !Number.isSafeInteger(c.naoParticipantes) ||
        !Number.isSafeInteger(c.categoriaTruckToco) ||
        !Number.isSafeInteger(c.categoriaOperadores) ||
        !Number.isSafeInteger(c.pendentes) ||
        !Number.isSafeInteger(previa.linhasRepetidasConsolidadas) ||
        !Number.isSafeInteger(previa.colaboradoresComDivergencia) ||
        c.gravacaoAutorizada !== false ||
        c.analisados < 0 ||
        c.naoParticipantes < 0 ||
        c.categoriaTruckToco < 0 ||
        c.categoriaOperadores < 0 ||
        c.pendentes < 0 ||
        (previa.linhasRepetidasConsolidadas ?? -1) < 0 ||
        (previa.colaboradoresComDivergencia ?? -1) < 0 ||
        c.analisados !== previa.linhasValidas ||
        c.naoParticipantes +
          c.categoriaTruckToco +
          c.categoriaOperadores +
          c.pendentes !== c.analisados
      ) {
        throw new Error("Resumo de classificação inconsistente.");
      }

      const comparacao = previa.comparacao;

      if (
        !comparacao ||
        !Number.isSafeInteger(comparacao.inclusoesConfirmadas) ||
        !Number.isSafeInteger(comparacao.inclusoesPotenciais) ||
        !Number.isSafeInteger(comparacao.atualizacoes) ||
        !Number.isSafeInteger(comparacao.semAlteracoes) ||
        !Number.isSafeInteger(comparacao.bloqueados) ||
        !Number.isSafeInteger(comparacao.conflitosManuais) ||
        !Number.isSafeInteger(
          comparacao.classificacoesManuaisCompativeis
        ) ||
        comparacao.inclusoesConfirmadas !== 0 ||
        comparacao.inclusoesPotenciais < 0 ||
        comparacao.atualizacoes < 0 ||
        comparacao.semAlteracoes < 0 ||
        comparacao.bloqueados < 0 ||
        comparacao.conflitosManuais < 0 ||
        comparacao.classificacoesManuaisCompativeis < 0 ||
        comparacao.coberturaGlobalVerificada !== false ||
        typeof comparacao.comparacaoConclusiva !== "boolean" ||
        comparacao.comparacaoConclusiva !==
          (comparacao.inclusoesPotenciais === 0) ||
        !Array.isArray(comparacao.erros) ||
        comparacao.inclusoesPotenciais +
          comparacao.atualizacoes +
          comparacao.semAlteracoes +
          comparacao.bloqueados !== previa.linhasValidas ||
        comparacao.conflitosManuais > comparacao.bloqueados ||
        comparacao.erros.length !== comparacao.bloqueados ||
        !comparacao.erros.every(
          item =>
            item &&
            Number.isSafeInteger(item.linha) &&
            Array.isArray(item.problemas) &&
            item.problemas.every(
              problema => typeof problema === "string"
            )
        )
      ) {
        throw new Error("Resumo da comparação inconsistente.");
      }

      const erros = previa.erros.every(
        item =>
          item &&
          Number.isSafeInteger(item.linha) &&
          Array.isArray(item.problemas) &&
          item.problemas.every(
            problema => typeof problema === "string"
          )
      );

      if (!erros) {
        throw new Error("Erros retornados em formato inválido.");
      }

      setResultado({
        aba: previa.aba,
        totalAnalisado: previa.totalAnalisado as number,
        linhasValidas: previa.linhasValidas as number,
        linhasComErro: previa.linhasComErro as number,
        erros: previa.erros,
        linhasRepetidasConsolidadas:
          previa.linhasRepetidasConsolidadas ?? 0,
        colaboradoresComDivergencia:
          previa.colaboradoresComDivergencia ?? 0,
        classificacao: c,
        comparacao,
      });
    } catch (falha) {
      setErro(
        falha instanceof Error
          ? falha.message
          : "Falha ao analisar a RH0034."
      );
    } finally {
      setCarregando(false);
    }
  }

  async function confirmar() {
    if (!podeSolicitarConfirmacao || !aceitou || !arquivo) return;

    // Evita confirmar arquivo trocado entre a previa e o envio.
    const arquivoEnviado = arquivo;
    setConfirmando(true);
    setErro("");
    setConcluido(null);

    try {
      const resposta = await fetch("/api/rh0034/confirmar", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          "Content-Type": TIPO_XLSX,
        },
        body: arquivoEnviado,
      });

      if (!resposta.ok) {
        if (resposta.status === 401) {
          throw new Error("Sua sessão expirou. Faça login novamente.");
        }
        if (resposta.status === 403) {
          throw new Error(
            "Confirmação desabilitada ou usuário não autorizado."
          );
        }
        if (resposta.status === 409) {
          throw new Error(
            "Confirmação recusada. Refaça a prévia e revise os conflitos."
          );
        }
        throw new Error("Não foi possível confirmar a importação.");
      }

      const dados: unknown = await resposta.json();

      if (!dados || typeof dados !== "object") {
        throw new Error("Resposta de confirmação inválida.");
      }

      const confirmado = dados as Record<string, unknown>;

      if (
        confirmado.gravacaoExecutada !== true ||
        typeof confirmado.importacaoId !== "string" ||
        !Number.isSafeInteger(confirmado.inseridos) ||
        !Number.isSafeInteger(confirmado.atualizados) ||
        !Number.isSafeInteger(confirmado.inalterados) ||
        Number(confirmado.inseridos) < 0 ||
        Number(confirmado.atualizados) < 0 ||
        Number(confirmado.inalterados) < 0
      ) {
        throw new Error("Retorno da importação inconsistente.");
      }

      setConcluido({
        importacaoId: confirmado.importacaoId,
        inseridos: Number(confirmado.inseridos),
        atualizados: Number(confirmado.atualizados),
        inalterados: Number(confirmado.inalterados),
      });
      setAceitou(false);
      setResultado(null);
    } catch (falha) {
      setErro(
        falha instanceof Error
          ? falha.message
          : "Falha na confirmação."
      );
      setAceitou(false);
      setResultado(null);
    } finally {
      setConfirmando(false);
    }
  }

  return (
    <section className="painel">
      <BlocoTitulo
        superior="RH0034 / ANÁLISE DE PLANILHA"
        titulo="Prévia da importação"
        descricao="Disponível apenas para administradores autorizados. A análise não grava dados."
      />

      <form onSubmit={analisar}>
        <div className="campo">
          <label htmlFor="rh0034-arquivo">
            Relatório RH0034 (.xlsx)
          </label>
          <input
            id="rh0034-arquivo"
            type="file"
            accept=".xlsx"
            disabled={carregando || confirmando}
            onChange={evento => {
              setArquivo(evento.target.files?.[0] ?? null);
              setResultado(null);
              setErro("");
              setAceitou(false);
              setConcluido(null);
            }}
          />
        </div>

        <button
          className="botao botao-secundario"
          type="submit"
          disabled={!arquivo || carregando || confirmando}
        >
          {carregando ? "Analisando..." : "Analisar planilha"}
        </button>
      </form>

      {erro && <p role="alert">{erro}</p>}

      {concluido && (
        <div role="status">
          <h3>Importação confirmada</h3>
          <p><strong>Incluídos:</strong> {concluido.inseridos}</p>
          <p><strong>Atualizados:</strong> {concluido.atualizados}</p>
          <p><strong>Sem alterações:</strong> {concluido.inalterados}</p>
          <p><strong>Identificador:</strong> {concluido.importacaoId}</p>
          <p>Os novos colaboradores aguardam classificação autorizada.</p>
        </div>
      )}

      {resultado && (
        <div role="status">
          <p><strong>Aba:</strong> {resultado.aba}</p>
          <p>
            <strong>Registros analisados:</strong>{" "}
            {resultado.totalAnalisado}
          </p>
          <p>
            <strong>Linhas válidas:</strong>{" "}
            {resultado.linhasValidas}
          </p>
          <p>
            <strong>Linhas com erro:</strong>{" "}
            {resultado.linhasComErro}
          </p>

          <h3>Triagem automática de participação</h3>
          <p>
            <strong>Truck/Toco/Bitruck — Categoria 6:</strong>{" "}
            {resultado.classificacao.categoriaTruckToco}
          </p>
          <p>
            <strong>Máquinas/Tratores — Categoria 8:</strong>{" "}
            {resultado.classificacao.categoriaOperadores}
          </p>
          <p>
            <strong>Não participantes:</strong>{" "}
            {resultado.classificacao.naoParticipantes}
          </p>
          <p>
            <strong>Pendentes de classificação:</strong>{" "}
            {resultado.classificacao.pendentes}
          </p>
          <p>
            <strong>Linhas repetidas consolidadas:</strong>{" "}
            {resultado.linhasRepetidasConsolidadas}
          </p>
          <p>
            <strong>Colaboradores com divergência:</strong>{" "}
            {resultado.colaboradoresComDivergencia}
          </p>
          <p>
            Classificação preliminar. Nenhuma categoria foi
            gravada no cadastro ou liberada para o ranking.
          </p>

          <h3>Comparação com o cadastro existente</h3>
          <p>
            <strong>Inclusões potenciais:</strong>{" "}
            {resultado.comparacao.inclusoesPotenciais}
          </p>
          <p>
            <strong>Atualizações identificadas:</strong>{" "}
            {resultado.comparacao.atualizacoes}
          </p>
          <p>
            <strong>Registros sem alterações:</strong>{" "}
            {resultado.comparacao.semAlteracoes}
          </p>
          <p>
            <strong>Registros bloqueados:</strong>{" "}
            {resultado.comparacao.bloqueados}
          </p>
          <p>
            <strong>Conflitos com classificação manual:</strong>{" "}
            {resultado.comparacao.conflitosManuais}
          </p>
          <p>
            <strong>Classificações manuais compatíveis:</strong>{" "}
            {resultado.comparacao.classificacoesManuaisCompativeis}
          </p>
          <p>
            <strong>Inclusões confirmadas:</strong> 0
          </p>
          <p>
            O cadastro foi comparado somente dentro do escopo
            visível ao usuário. A inexistência global de
            colaboradores não foi comprovada. Inclusões
            potenciais exigem verificação adicional.
          </p>

          {resultado.comparacao.erros.length > 0 && (
            <div>
              <h3>Bloqueios na comparação</h3>
              <ul>
                {resultado.comparacao.erros
                  .slice(0, 30)
                  .map((item, indice) => (
                    <li key={`comparacao-${item.linha}-${indice}`}>
                      Linha {item.linha}:{" "}
                      {item.problemas.join("; ")}
                    </li>
                  ))}
              </ul>
              {resultado.comparacao.erros.length > 30 && (
                <p>Exibindo os primeiros 30 bloqueios.</p>
              )}
            </div>
          )}

          {resultado.erros.length > 0 && (
            <div>
              <h3>Inconsistências identificadas</h3>
              <ul>
                {resultado.erros.slice(0, 30).map((item, indice) => (
                  <li key={`${item.linha}-${indice}`}>
                    Linha {item.linha}:{" "}
                    {item.problemas.join("; ")}
                  </li>
                ))}
              </ul>
              {resultado.erros.length > 30 && (
                <p>
                  Exibindo as primeiras 30 linhas com erro.
                </p>
              )}
            </div>
          )}

          {!confirmacaoDisponivel && (
            <p>
              <strong>Somente prévia.</strong>{" "}
              A confirmação ainda não foi habilitada neste ambiente.
              Nenhum colaborador foi incluído ou atualizado.
            </p>
          )}

          {confirmacaoDisponivel && (
            <div>
              <h3>Confirmar importação</h3>

              {resultado.linhasComErro > 0 ||
              resultado.comparacao.bloqueados > 0 ? (
                <p role="status">
                  A confirmação está bloqueada enquanto houver erros
                  ou conflitos. Corrija e analise novamente.
                </p>
              ) : (
                <>
                  <p>
                    Revise os números acima. As inclusões potenciais
                    ainda passarão pela verificação definitiva
                    de duplicidade e filial no banco de dados.
                  </p>

                  <label>
                    <input
                      type="checkbox"
                      checked={aceitou}
                      disabled={!podeSolicitarConfirmacao}
                      onChange={evento =>
                        setAceitou(evento.target.checked)
                      }
                    />{" "}
                    Revisei a prévia e autorizo a confirmação deste lote.
                  </label>

                  <div className="controles">
                    <button
                      className="botao"
                      type="button"
                      disabled={!podeSolicitarConfirmacao || !aceitou}
                      onClick={() => void confirmar()}
                    >
                      {confirmando
                        ? "Confirmando..."
                        : "Confirmar importação"}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
