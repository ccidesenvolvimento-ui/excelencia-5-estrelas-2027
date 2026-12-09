"use client";

import {
  adquirirBloqueioClassificacao,
  liberarBloqueioClassificacao
} from "./controle-classificacao-rh0034";

import { useRef, useState } from "react";

import {
  lerReferenciaClassificacao,
  guardarReferenciaClassificacao,
  removerReferenciaClassificacao,
  notificacaoClassificacao
} from "./ConciliacaoClassificacaoRh0034";

type Colaborador = {
  id: string;
  nome: string;
  matricula: string;
  funcao: string | null;
  filial_id: string;
};

type TipoDecisao =
  "automatica" | "manual" | "nao_participa";

const categorias = [
  { id: 1, nome: "Florestal" },
  { id: 2, nome: "Sucro" },
  { id: 3, nome: "Mineração" },
  { id: 4, nome: "Bebidas" },
  { id: 5, nome: "Rodoviário – Cavalo Mecânico" },
  { id: 6, nome: "Motoristas de Truck/Toco" },
  { id: 7, nome: "E-commerce" },
  { id: 8, nome: "Operadores de Máquinas e Tratores" },
];

export default function ClassificacaoRh0034({
  colaborador,
  aoFechar,
  aoConfirmar,
  habilitada,
}: {
  colaborador: Colaborador;
  aoFechar: () => void;
  aoConfirmar: () => void;
  habilitada: boolean;
}) {

  const [tipo, setTipo] =
    useState<TipoDecisao>("manual");

  const [categoria, setCategoria] =
    useState("");

  const [motivo, setMotivo] =
    useState("");

  const [revisando, setRevisando] =
    useState(false);

  const [revisado, setRevisado] =
    useState(false);

  const [mensagem, setMensagem] =
    useState("");

  const [confirmando, setConfirmando] =
    useState(false);

  const [indeterminada, setIndeterminada] =
    useState(false);

  const ocupado = useRef(false);

  const [comprovante, setComprovante] = useState<{
    operacaoId: string;
    comprovante: string;
    expiraEm: number;
  } | null>(null);

  const bloqueado =
    revisando || confirmando || indeterminada;

  const categoriaValida =
    tipo === "nao_participa" ||
    categorias.some(c => String(c.id) === categoria);

  const formularioValido =
    categoriaValida &&
    motivo.trim().length >= 10 &&
    motivo.trim().length <= 500;

  function alterarTipo(valor: TipoDecisao) {
    setTipo(valor);
    setCategoria("");
    setRevisado(false);
    setComprovante(null);
    setMensagem("");
  }

  async function revisar() {

    if (!formularioValido || bloqueado) return;

    setRevisando(true);
    setRevisado(false);
    setComprovante(null);
    setMensagem("");

    try {

      const categoriaId = tipo === "nao_participa"
        ? null
        : Number(categoria);

      const resposta = await fetch(
        "/api/rh0034/classificar",
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            colaboradorId: colaborador.id,
            decisao: {
              tipo,
              categoriaId,
            },
            motivo: motivo.trim(),
          }),
        }
      );

      const resultado = await resposta.json();

      if (!resposta.ok) {

        setMensagem(
          resposta.status === 401
            ? "Sessão expirada. Faça login novamente."
            : typeof resultado.erro === "string"
              ? resultado.erro
              : "Classificação não autorizada."
        );

        return;
      }

      if (
        resultado.estado !== "revisada_sem_persistencia" ||
        resultado.colaboradorId !== colaborador.id ||
        resultado.categoriaId !== categoriaId ||
        resultado.categorizacaoStatus !== tipo ||
        resultado.participaPrograma !== (categoriaId !== null) ||
        resultado.competenciaInicio !== "2027-01-01" ||
        resultado.exigeValidacaoHistorica !== true ||
        resultado.podeConfirmar !== false ||
        resultado.gravacaoExecutada !== false
      ) {
        throw new Error("Resposta inconsistente.");
      }

      if (habilitada) {

        if (
          typeof resultado.operacaoId !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
            resultado.operacaoId
          ) ||
          typeof resultado.comprovante !== "string" ||
          resultado.comprovante.length > 2048 ||
          !/^[A-Za-z0-9_-]+\.[a-f0-9]{64}$/.test(
            resultado.comprovante
          ) ||
          !Number.isSafeInteger(resultado.expiraEm) ||
          resultado.expiraEm <= Date.now()
        ) {
          throw new Error("Comprovante inválido.");
        }

        setComprovante({
          operacaoId: resultado.operacaoId,
          comprovante: resultado.comprovante,
          expiraEm: resultado.expiraEm
        });

      }

      setRevisado(true);

      setMensagem(
        "Regras de classificação verificadas pelo servidor. " +
        "A validação histórica será realizada na confirmação. " +
        "Nenhum dado foi gravado."
      );

    } catch {

      setMensagem(
        "Não foi possível revisar a classificação. " +
        "Tente novamente."
      );

    } finally {
      setRevisando(false);
    }

  }

  async function confirmar() {

    if (
      !habilitada ||
      !revisado ||
      !formularioValido ||
      bloqueado ||
      ocupado.current
    ) return;

    const bloqueio =
      adquirirBloqueioClassificacao("confirmacao");

    if (!bloqueio) {

      setMensagem(
        "Existe outra operação em andamento. " +
        "Aguarde a conclusão antes de continuar."
      );

      return;

    }

    ocupado.current = true;

    setConfirmando(true);
    setMensagem("");

    const categoriaId =
      tipo === "nao_participa"
        ? null
        : Number(categoria);

    let enviada = false;

    try {

      notificacaoClassificacao();

      if (lerReferenciaClassificacao() !== null) {

        setMensagem(
          "Já existe uma operação pendente. " +
          "Utilize o painel de conciliação."
        );

        return;

      }

      if (
        !window.isSecureContext ||
        !comprovante ||
        comprovante.expiraEm <= Date.now()
      ) {
        setRevisado(false);
        setComprovante(null);

        setMensagem(
          "Comprovante inválido ou expirado. " +
          "Revise novamente a classificação."
        );

        return;
      }

      const referencia = {
        colaboradorId: colaborador.id,
        operacaoId: comprovante.operacaoId,
        comprovante: comprovante.comprovante
      };

      guardarReferenciaClassificacao(
        referencia
      );

      notificacaoClassificacao();

      enviada = true;

      const resposta = await fetch(
        "/api/rh0034/classificar/confirmar",
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            ...referencia,
            decisao: {
              tipo,
              categoriaId
            },
            motivo: motivo.trim()
          })
        }
      );

      const resultado = await resposta.json();

      const referenciaValida =
        resultado.colaboradorId ===
          referencia.colaboradorId &&
        resultado.operacaoId ===
          referencia.operacaoId &&
        resultado.reenvioAutomaticoPermitido === false;

      if (
        resposta.ok &&
        referenciaValida &&
        resultado.estado === "confirmada" &&
        resultado.confirmacaoComprovada === true &&
        resultado.gravacaoExecutada === true &&
        resultado.historicoId === referencia.operacaoId &&
        resultado.categoriaId === categoriaId &&
        resultado.status === tipo &&
        resultado.competenciaInicio === "2027-01-01"
      ) {

        removerReferenciaClassificacao(
          referencia
        );

        notificacaoClassificacao();

        aoConfirmar();

        return;

      }

      if (
        [403, 409].includes(resposta.status) &&
        referenciaValida &&
        resultado.estado === "recusada" &&
        resultado.gravacaoExecutada === false
      ) {

        // Consultar antes de descartar a referência.
        // Outra solicitação pode ter sido confirmada.

        setIndeterminada(true);

        setMensagem(
          "A solicitação foi recusada. " +
          "Consulte a referência da operação antes de qualquer novo envio."
        );

        return;

      }

      throw new Error("Resultado indeterminado.");

    } catch {

      if (enviada) {

        setIndeterminada(true);

        setMensagem(
          "Não foi possível comprovar a confirmação. " +
          "Utilize o painel de conciliação. " +
          "Não reenvie a solicitação."
        );

      } else {

        setMensagem(
          "Não foi possível preparar a confirmação com segurança. " +
          "Nenhuma solicitação foi enviada."
        );

      }

    } finally {

      ocupado.current = false;

      liberarBloqueioClassificacao(bloqueio);

      setConfirmando(false);

      notificacaoClassificacao();

    }

  }

  const categoriaEscolhida = categorias.find(
    c => String(c.id) === categoria
  );

  return (
    <section
      className="painel"
      aria-labelledby="titulo-classificacao"
    >

      <div className="controles">
        <h2 id="titulo-classificacao">
          Classificação inicial
        </h2>

        <button
          type="button"
          className="botao botao-secundario"
          disabled={revisando || confirmando}
          onClick={aoFechar}
        >
          Fechar
        </button>
      </div>

      <p>
        <strong>{colaborador.nome}</strong>
        {" · "}
        Matrícula {colaborador.matricula}
      </p>

      <p>
        Função RH: {colaborador.funcao ?? "Não informada"}
      </p>

      <p>Competência inicial: Janeiro/2027</p>

      <p role="status">
        {habilitada
          ? "Ambiente piloto. A confirmação depende da validação transacional."
          : "Ambiente de homologação. A gravação permanente está bloqueada."}
      </p>

      <div className="controles">

        <div className="campo">
          <label htmlFor="rh-classificacao-tipo">
            Tipo de classificação
          </label>

          <select
            id="rh-classificacao-tipo"
            disabled={bloqueado}
            value={tipo}
            onChange={e =>
              alterarTipo(e.target.value as TipoDecisao)
            }
          >
            <option value="manual">
              Classificação manual
            </option>

            <option value="automatica">
              Aplicar regra automática
            </option>

            <option value="nao_participa">
              Não participa do programa
            </option>
          </select>
        </div>

        {tipo !== "nao_participa" && (
          <div className="campo">
            <label htmlFor="rh-classificacao-categoria">
              Categoria do programa
            </label>

            <select
              id="rh-classificacao-categoria"
              disabled={bloqueado}
              value={categoria}
              onChange={e => {
                setCategoria(e.target.value);
                setRevisado(false);
    setComprovante(null);
                setMensagem("");
              }}
            >
              <option value="">
                Selecione a categoria
              </option>

              {categorias.map(item => (
                <option
                  key={item.id}
                  value={item.id}
                >
                  {item.nome}
                </option>
              ))}
            </select>
          </div>
        )}

      </div>

      <div className="campo">
        <label htmlFor="rh-classificacao-motivo">
          Justificativa obrigatória
        </label>

        <textarea
          id="rh-classificacao-motivo"
          rows={4}
          maxLength={500}
          disabled={bloqueado}
          value={motivo}
          placeholder="Descreva o motivo da classificação."
          onChange={e => {
            setMotivo(e.target.value);
            setRevisado(false);
    setComprovante(null);
            setMensagem("");
          }}
        />

        <small>{motivo.length}/500 caracteres</small>
      </div>

      <div className="controles">

        <button
          type="button"
          className="botao botao-secundario"
          disabled={!formularioValido || bloqueado}
          onClick={revisar}
        >
          {revisando
            ? "Revisando classificação..."
            : "Revisar classificação"}
        </button>

        <button
          type="button"
          className="botao"
          disabled={
            !habilitada ||
            !revisado ||
            !comprovante ||
            !formularioValido ||
            bloqueado
          }
          onClick={confirmar}
          title={
            habilitada
              ? "Confirmar decisão revisada"
              : "Confirmação ainda em homologação"
          }
        >
          {confirmando
            ? "Confirmando classificação..."
            : "Confirmar classificação"}
        </button>

      </div>

      {!revisado && mensagem && (
        <p role="alert">{mensagem}</p>
      )}

      {revisado && (
        <div role="status">

          <p>
            <strong>Decisão proposta:</strong>
            {" "}
            {tipo === "nao_participa"
              ? "Não participa do programa"
              : categoriaEscolhida?.nome}
          </p>

          <p>
            <strong>Justificativa:</strong>
            {" "}{motivo.trim()}
          </p>

          <p>{mensagem}</p>

        </div>
      )}

    </section>
  );

}
