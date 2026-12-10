"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import ConfirmacaoRh0034 from "./ConfirmacaoRh0034";
import styles from "./rh0034.module.css";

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

export default function PreviaRh0034({
  aoConfirmar,
  aoFechar,
}: {
  aoConfirmar: () => void;
  aoFechar: () => void;
}) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [ocupadoConfirmacao, setOcupadoConfirmacao] =
    useState(false);

  const travaAnalise = useRef(false);

  const dialogo = useRef<HTMLDialogElement>(null);
  const seletorArquivo = useRef<HTMLInputElement>(null);
  const travaConfirmacao = useRef(false);
  const [arrastando, setArrastando] = useState(false);

  const ocupado = carregando || ocupadoConfirmacao;

  useEffect(() => {
    const elemento = dialogo.current;
    if (!elemento) return;

    const focoAnterior = document.activeElement;
    const overflowAnterior = document.body.style.overflow;

    elemento.showModal();
    document.body.style.overflow = "hidden";

    return () => {
      elemento.close();
      document.body.style.overflow = overflowAnterior;

      if (focoAnterior instanceof HTMLElement) {
        focoAnterior.focus();
      }
    };
  }, []);

  function fechar() {
    if (
      ocupado ||
      travaAnalise.current ||
      travaConfirmacao.current
    ) return;

    aoFechar();
  }

  function selecionarArquivo(novo: File | null) {
    if (
      ocupado ||
      travaAnalise.current ||
      travaConfirmacao.current
    ) return;

    setResultado(null);
    setErro("");

    if (
      novo &&
      (
        !novo.name.toLowerCase().endsWith(".xlsx") ||
        novo.size === 0 ||
        novo.size > LIMITE_BYTES
      )
    ) {
      setArquivo(null);
      setErro("Selecione um XLSX não vazio de até 15 MB.");
      return;
    }

    setArquivo(novo);
  }

  const confirmacaoDisponivel =
    process.env.NEXT_PUBLIC_EXCELENCIA_RH0034_CONFIRMACAO_SEGURA_ENABLED === "true";

  const previaValida =
    !!arquivo &&
    !!resultado &&
    resultado.linhasValidas > 0 &&
    resultado.linhasComErro === 0 &&
    resultado.erros.length === 0 &&
    resultado.colaboradoresComDivergencia === 0 &&
    resultado.comparacao.bloqueados === 0 &&
    resultado.comparacao.conflitosManuais === 0;

  async function analisar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();

    if (
      !arquivo ||
      carregando ||
      ocupadoConfirmacao ||
      travaAnalise.current
    ) return;

    setErro("");
    setResultado(null);

    if (
      !arquivo.name.toLowerCase().endsWith(".xlsx") ||
      arquivo.size === 0 ||
      arquivo.size > LIMITE_BYTES
    ) {
      setErro("Selecione um XLSX não vazio de até 15 MB.");
      return;
    }

    travaAnalise.current = true;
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
      travaAnalise.current = false;
      setCarregando(false);
    }
  }

  return (
    <dialog
      ref={dialogo}
      className={`${styles.modalClassificacao} ${styles.modalImportacao}`}
      aria-modal="true"
      aria-labelledby="rh0034-modal-titulo"
      onCancel={evento => {
        evento.preventDefault();
        fechar();
      }}
    >
      <header className={styles.modalCabecalho}>
        <div>
          <span className={styles.modalIdentificacao}>
            RH0034 / IMPORTAÇÃO CADASTRAL
          </span>
          <h2 id="rh0034-modal-titulo">
            Importar RH0034
          </h2>
          <p>
            Atualize o cadastro de colaboradores com a planilha RH0034.
          </p>
        </div>

        <button
          type="button"
          className={styles.modalFechar}
          disabled={ocupado}
          aria-label="Fechar importação"
          onClick={fechar}
        >
          ×
        </button>
      </header>

      <form onSubmit={analisar}>

        <input
          ref={seletorArquivo}
          id="rh0034-arquivo"
          className={styles.inputArquivo}
          type="file"
          accept=".xlsx"
          tabIndex={-1}
          aria-label="Relatório RH0034 (.xlsx)"
          disabled={ocupado}
          onChange={evento => {
            selecionarArquivo(
              evento.target.files?.[0] ?? null
            );
            evento.target.value = "";
          }}
        />

        <div
          className={`${styles.zonaSoltar} ${
            arrastando ? styles.arrastando : ""
          }`}
          onDragOver={evento => {
            evento.preventDefault();
            if (!ocupado) setArrastando(true);
          }}
          onDragLeave={() => setArrastando(false)}
          onDrop={evento => {
            evento.preventDefault();
            setArrastando(false);

            if (ocupado) return;

            if (evento.dataTransfer.files.length !== 1) {
              setErro("Selecione uma única planilha por vez.");
              return;
            }

            selecionarArquivo(
              evento.dataTransfer.files[0] ?? null
            );
          }}
        >
          <span className={styles.iconeArquivo}>
            <svg
              width="29"
              height="29"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 16V3m-5 5 5-5 5 5"/>
              <path d="M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>
            </svg>
          </span>

          <strong>
            Arraste sua planilha até aqui
          </strong>

          <span>
            ou selecione o arquivo no seu computador
          </span>

          <button
            type="button"
            className="botao botao-secundario"
            disabled={ocupado}
            onClick={() => seletorArquivo.current?.click()}
          >
            Selecionar planilha
          </button>

          <span>Formato .xlsx · Até 15 MB</span>
        </div>

        {arquivo && (
          <div className={styles.arquivoEscolhido}>
            <span aria-hidden="true">▤</span>

            <div>
              <strong>{arquivo.name}</strong>
              <small>
                {(arquivo.size / 1024).toFixed(1)} KB
              </small>
            </div>

            <button
              type="button"
              disabled={ocupado}
              aria-label="Remover planilha selecionada"
              onClick={() => selecionarArquivo(null)}
            >
              ×
            </button>
          </div>
        )}

        <p className={styles.notaPrivacidade}>
          Nenhum dado será alterado antes da confirmação.
          Operações disponíveis apenas para administradores autorizados.
        </p>

        <div className={styles.modalAcoes}>
          <button
            type="button"
            className="botao botao-secundario"
            disabled={ocupado}
            onClick={fechar}
          >
            Cancelar
          </button>

          <button
            className="botao"
            type="submit"
            disabled={!arquivo || ocupado}
          >
            {carregando ? "Analisando..." : "Analisar planilha"}
          </button>
        </div>
      </form>

      {erro && <p role="alert">{erro}</p>}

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

        </div>
      )}
      {confirmacaoDisponivel && (
        <ConfirmacaoRh0034
          arquivo={arquivo}
          previaValida={previaValida}
          quantidade={resultado?.linhasValidas ?? 0}
          inclusoes={resultado?.comparacao.inclusoesPotenciais ?? 0}
          atualizacoes={resultado?.comparacao.atualizacoes ?? 0}
          inalterados={resultado?.comparacao.semAlteracoes ?? 0}
          analisando={carregando}
          aoAlterarOcupacao={valor => {
            travaConfirmacao.current = valor;
            setOcupadoConfirmacao(valor);
          }}
          aoConfirmar={() => {
            setResultado(null);
            aoConfirmar();
          }}
        />
      )}
    </dialog>
  );
}
