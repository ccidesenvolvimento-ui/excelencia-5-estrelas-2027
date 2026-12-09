"use client";

import {
  adquirirBloqueioClassificacao,
  liberarBloqueioClassificacao,
  consultarBloqueioClassificacao
} from "./controle-classificacao-rh0034";

import {
  useEffect,
  useRef,
  useState
} from "react";

export const CHAVE_CLASSIFICACAO_PENDENTE =
  "excelencia2027:rh0034:classificacao:pendente:v1";

export type ReferenciaClassificacao = {
  colaboradorId: string;
  operacaoId: string;
  comprovante: string;
};

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function lerReferenciaClassificacao():
  ReferenciaClassificacao | null {

  const valor = sessionStorage.getItem(
    CHAVE_CLASSIFICACAO_PENDENTE
  );

  if (valor === null) return null;

  const dados: unknown = JSON.parse(valor);

  if (
    !dados ||
    typeof dados !== "object" ||
    Array.isArray(dados)
  ) {
    throw new Error("Referência inválida.");
  }

  const referencia =
    dados as Record<string, unknown>;

  if (
    Object.keys(referencia).length !== 3 ||
      typeof referencia.comprovante !== "string" ||
      referencia.comprovante.length > 2048 ||
      !/^[A-Za-z0-9_-]+\.[a-f0-9]{64}$/.test(
        referencia.comprovante
      ) ||
    typeof referencia.colaboradorId !== "string" ||
    typeof referencia.operacaoId !== "string" ||
    !UUID.test(referencia.colaboradorId) ||
    !UUID_V4.test(referencia.operacaoId)
  ) {
    throw new Error("Referência inválida.");
  }

  return {
    colaboradorId: referencia.colaboradorId,
    operacaoId: referencia.operacaoId,
    comprovante: referencia.comprovante
  };

}

export function guardarReferenciaClassificacao(
  referencia: ReferenciaClassificacao
) {

  if (lerReferenciaClassificacao() !== null) {
    throw new Error("Existe uma operação pendente.");
  }

  sessionStorage.setItem(
    CHAVE_CLASSIFICACAO_PENDENTE,
    JSON.stringify(referencia)
  );

  const armazenada =
    lerReferenciaClassificacao();

  if (
    !armazenada ||
    armazenada.colaboradorId !==
      referencia.colaboradorId ||
    armazenada.operacaoId !==
      referencia.operacaoId ||
    armazenada.comprovante !== referencia.comprovante
  ) {
    throw new Error("Referência não preservada.");
  }

}

export function removerReferenciaClassificacao(
  referencia: ReferenciaClassificacao
) {

  const armazenada =
    lerReferenciaClassificacao();

  if (
    !armazenada ||
    armazenada.colaboradorId !==
      referencia.colaboradorId ||
    armazenada.operacaoId !==
      referencia.operacaoId ||
    armazenada.comprovante !== referencia.comprovante
  ) {
    throw new Error("Referência divergente.");
  }

  sessionStorage.removeItem(
    CHAVE_CLASSIFICACAO_PENDENTE
  );

}

export function notificacaoClassificacao() {

  window.dispatchEvent(
    new Event("excelencia-classificacao-alterada")
  );

}

export default function ConciliacaoClassificacaoRh0034({
  habilitada,
  aoConfirmar
}: {
  habilitada: boolean;
  aoConfirmar: () => void;
}) {

  const [referencia, setReferencia] =
    useState<ReferenciaClassificacao | null>(null);

  const [erro, setErro] =
    useState("");

  const [consultando, setConsultando] =
    useState(false);

  const [mensagem, setMensagem] =
    useState("");

  const ocupado = useRef(false);

  const [operacaoEmAndamento, setOperacaoEmAndamento] =
    useState(false);

  useEffect(() => {

    function atualizar() {

      setOperacaoEmAndamento(
        consultarBloqueioClassificacao() !== null
      );

      try {

        setReferencia(
          lerReferenciaClassificacao()
        );

        setErro("");

      } catch {

        setErro(
          "Não foi possível recuperar a referência local. " +
          "Não realize outra confirmação antes da verificação administrativa."
        );

      }

    }

    atualizar();

    window.addEventListener(
      "excelencia-classificacao-alterada",
      atualizar
    );

    return () => window.removeEventListener(
      "excelencia-classificacao-alterada",
      atualizar
    );

  }, []);

  async function conciliar(encerramento = false) {

    if (
      !habilitada ||
      !referencia ||
      ocupado.current
    ) return;

    if (
      encerramento &&
      !window.confirm(
        "Encerrar definitivamente esta operação? " +
        "Se a classificação já estiver confirmada, ela será preservada. " +
        "Nenhum reenvio será realizado automaticamente."
      )
    ) return;

    const bloqueio =
      adquirirBloqueioClassificacao("conciliacao");

    if (!bloqueio) return;

    ocupado.current = true;

    setConsultando(true);
    setMensagem("");

    try {

      notificacaoClassificacao();

      const atual = lerReferenciaClassificacao();

      if (
        !atual ||
        atual.colaboradorId !== referencia.colaboradorId ||
        atual.operacaoId !== referencia.operacaoId ||
        atual.comprovante !== referencia.comprovante
      ) {
        throw new Error("Referencia desatualizada.");
      }

      const resposta = await fetch(
        encerramento
          ? "/api/rh0034/classificar/encerrar"
          : "/api/rh0034/classificar/conciliar",
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(referencia)
        }
      );

      const resultado = await resposta.json();

      if (
        !resposta.ok ||
        resultado.colaboradorId !==
          referencia.colaboradorId ||
        resultado.operacaoId !==
          referencia.operacaoId ||
        resultado.reenvioAutomaticoPermitido !== false
      ) {
        throw new Error("Consulta inconsistente.");
      }

      if (
        encerramento &&
        resultado.estado === "encerrada_sem_confirmacao" &&
        resultado.encerramentoRegistrado === true &&
        resultado.transacaoComprovada === true &&
        resultado.resultadoDesconhecido === false &&
        resultado.confirmacaoComprovada === false &&
        resultado.gravacaoExecutada === false
      ) {

        removerReferenciaClassificacao(referencia);

        setReferencia(null);

        setMensagem(
          "Operação encerrada definitivamente. " +
          "Uma nova classificação exige nova revisão."
        );

        notificacaoClassificacao();

        aoConfirmar();

        return;

      }

      if (
        resultado.estado === "nao_localizada" &&
        resultado.confirmacaoComprovada === false &&
        resultado.resultadoDesconhecido === true
      ) {

        setMensagem(
          "A operação ainda não foi localizada. " +
          "Isso não comprova que a gravação falhou. " +
          "Consulte novamente, sem reenviar a classificação."
        );

        return;

      }

      if (
        resultado.estado !== "confirmada" ||
        resultado.confirmacaoComprovada !== true ||
        resultado.gravacaoExecutada !== true ||
        resultado.resultadoDesconhecido !== false ||
        resultado.historicoId !==
          referencia.operacaoId ||
        resultado.competenciaInicio !== "2027-01-01"
      ) {
        throw new Error("Confirmação inconsistente.");
      }

      removerReferenciaClassificacao(
        referencia
      );

      setReferencia(null);

      setMensagem(
        "Classificação localizada e confirmada. " +
        "A listagem foi atualizada."
      );

      notificacaoClassificacao();

      aoConfirmar();

    } catch {

      setMensagem(
        "Não foi possível concluir a consulta. " +
        "A referência permanece preservada. " +
        "Não reenvie a confirmação."
      );

    } finally {

      ocupado.current = false;

      liberarBloqueioClassificacao(bloqueio);

      setConsultando(false);

      notificacaoClassificacao();

    }

  }

  if (!referencia && !erro && !mensagem) {
    return null;
  }

  return (
    <section className="painel">
      <h2>Conciliação de classificação</h2>

      {erro && <p role="alert">{erro}</p>}

      {referencia && (
        <>
          <p>
            Existe uma operação de classificação
            aguardando verificação.
          </p>

          <p>
            Referência:{" "}
            <code>{referencia.operacaoId}</code>
          </p>

          <p>
            Identificador do colaborador:{" "}
            <code>{referencia.colaboradorId}</code>
          </p>

          <button
            type="button"
            className="botao botao-secundario"
            disabled={
              !habilitada ||
              consultando ||
              operacaoEmAndamento
            }
            onClick={() => void conciliar(false)}
          >
            {consultando
              ? "Consultando..."
              : "Consultar resultado da classificação"}
          </button>

          <button
            type="button"
            className="botao botao-secundario"
            disabled={
              !habilitada ||
              consultando ||
              operacaoEmAndamento
            }
            onClick={() => void conciliar(true)}
          >
            Encerrar operação pendente
          </button>

          {operacaoEmAndamento && !consultando && (
            <p role="status">
              Confirmação em andamento.
              A consulta será disponibilizada após sua conclusão.
            </p>
          )}

          {!habilitada && (
            <p>
              Conciliação indisponível neste ambiente.
            </p>
          )}
        </>
      )}

      {mensagem && (
        <p role="status">{mensagem}</p>
      )}
    </section>
  );

}
