"use client";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  chavePendenciaPorUsuario,
  comTravaConfirmacao,
} from "@/lib/isolamento-confirmacao-interface";

const MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const HEX32 = /^[a-f0-9]{32}$/;
const HEX64 = /^[a-f0-9]{64}$/;

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LEGADO =
  "excelencia2027.confirmacao-notas-pendente.v1";

type Referencia = {
  preparacaoId: string;
  arquivoSha256: string;
};

type Contadores = {
  inseridos: number;
  atualizados: number;
  inalterados: number;
};

type Preparacao = Referencia & Contadores & {
  comprovante: string;
  expiraEm: number;
  quantidade: number;
  confirmacaoDisponivel: boolean;
  arquivo: File;
  chaveLocal: string;
};

type Confirmacao = Referencia & Contadores & {
  importacaoId: string;
  quantidade: number;
};

type Props = {
  arquivo: File | null;
  previaValida: boolean;
  quantidade: number;
  inclusoes: number;
  atualizacoes: number;
  inalterados: number;
  analisando: boolean;
  aoConfirmar: () => void;
  aoAlterarOcupacao: (ocupado: boolean) => void;
};

function objeto(
  valor: unknown
): Record<string, unknown> {

  if (
    !valor ||
    typeof valor !== "object" ||
    Array.isArray(valor)
  ) {
    throw new Error("Resposta inválida do servidor.");
  }

  return valor as Record<string, unknown>;
}

function inteiro(valor: unknown): number {

  if (
    typeof valor !== "number" ||
    !Number.isSafeInteger(valor) ||
    valor < 0
  ) {
    throw new Error("Contadores RH0034 inválidos.");
  }

  return valor;
}

function interpretarReferencia(
  valor: unknown
): Referencia {

  const d = objeto(valor);

  if (
    typeof d.preparacaoId !== "string" ||
    !HEX32.test(d.preparacaoId) ||
    typeof d.arquivoSha256 !== "string" ||
    !HEX64.test(d.arquivoSha256)
  ) {
    throw new Error(
      "Referência de conciliação inválida."
    );
  }

  return {
    preparacaoId: d.preparacaoId,
    arquivoSha256: d.arquivoSha256,
  };
}

function lerPendencia(
  chave: string
): Referencia | null {

  const texto = localStorage.getItem(chave);

  if (texto === null) return null;

  return interpretarReferencia(
    JSON.parse(texto)
  );
}

async function chaveSessao(): Promise<string> {

  const resposta = await fetch(
    "/api/auth/piloto/sessao",
    {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    }
  );

  if (!resposta.ok) {
    throw new Error(
      "Sessão indisponível. Faça login novamente."
    );
  }

  const d = objeto(await resposta.json());

  if (
    d.autenticado !== true ||
    d.administrador !== true ||
    !Array.isArray(d.permissoes) ||
    !d.permissoes.includes("RH0034:Visualizar") ||
    !Array.isArray(d.filiais) ||
    d.filiais.length === 0
  ) {
    throw new Error(
      "Sessão sem autorização administrativa RH0034."
    );
  }

  // Utilizar o mesmo escopo de identidade das notas,
  // mas uma chave de armazenamento distinta.

  return chavePendenciaPorUsuario(
    d.escopoArmazenamento
  ) + ":rh0034";
}

function interpretarConfirmacao(
  valor: unknown,
  referencia: Referencia
): Confirmacao {

  const d = objeto(valor);

  const r = interpretarReferencia(d);

  const inseridos = inteiro(d.inseridos);
  const atualizados = inteiro(d.atualizados);
  const inalterados = inteiro(d.inalterados);
  const quantidade = inteiro(d.quantidade);

  if (
    d.estado !== "confirmada" ||
    d.confirmacaoComprovada !== true ||
    d.reenvioAutomaticoPermitido !== false ||
    r.preparacaoId !== referencia.preparacaoId ||
    r.arquivoSha256 !== referencia.arquivoSha256 ||
    typeof d.importacaoId !== "string" ||
    !UUID.test(d.importacaoId) ||
    quantidade === 0 ||
    inseridos + atualizados + inalterados !== quantidade
  ) {
    throw new Error(
      "Resultado de confirmação não comprovado."
    );
  }

  return {
    ...r,
    importacaoId: d.importacaoId,
    quantidade,
    inseridos,
    atualizados,
    inalterados,
  };
}

async function hashArquivo(
  arquivo: File
): Promise<string> {

  const hash = await crypto.subtle.digest(
    "SHA-256",
    await arquivo.arrayBuffer()
  );

  return Array.from(
    new Uint8Array(hash),
    byte => byte.toString(16).padStart(2, "0")
  ).join("");
}

async function enviar(
  rota: "preparar" | "confirmar" | "conciliar",
  corpo: File | Referencia,
  comprovante?: string
) {

  const json = rota === "conciliar";

  const resposta = await fetch(
    `/api/rh0034/${rota}`,
    {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      signal: AbortSignal.timeout(60000),
      headers: {
        "Content-Type": json
          ? "application/json"
          : MIME,
        ...(comprovante
          ? {
              "X-RH0034-Comprovante": comprovante,
            }
          : {}),
      },
      body: json
        ? JSON.stringify(corpo)
        : corpo as File,
    }
  );

  if (!resposta.ok) {

    if (resposta.status === 401) {
      throw new Error(
        "Sua sessão expirou. Faça login novamente."
      );
    }

    if (resposta.status === 403) {
      throw new Error(
        "Operação desabilitada ou não autorizada."
      );
    }

    if (resposta.status === 409) {
      throw new Error(
        "Preparação desatualizada, duplicidade ou conflito cadastral."
      );
    }

    throw new Error(
      "Não foi possível concluir a operação RH0034."
    );
  }

  return objeto(await resposta.json());
}

export default function ConfirmacaoRh0034(
  props: Props
) {

  const [preparacao, setPreparacao] =
    useState<Preparacao | null>(null);

  const [pendencia, setPendencia] =
    useState<Referencia | null>(null);

  const [confirmado, setConfirmado] =
    useState<Confirmacao | null>(null);

  const [ocupado, setOcupado] =
    useState(false);

  const [sessaoPronta, setSessaoPronta] =
    useState(false);

  const [aceitou, setAceitou] =
    useState(false);

  const [mensagem, setMensagem] =
    useState("");

  const [agora, setAgora] =
    useState(0);

  const travaLocal = useRef(false);

  const chaveLocal = useRef<string | null>(null);

  const propsAtuais = useRef(props);
  propsAtuais.current = props;

  const expirado =
    !!preparacao &&
    agora >= preparacao.expiraEm;

  useEffect(() => {

    const atualizar = () => setAgora(Date.now());

    atualizar();

    const timer = window.setInterval(
      atualizar,
      1000
    );

    return () => window.clearInterval(timer);

  }, []);

  useEffect(() => {

    let ativo = true;

    async function carregarSessao() {

      try {

        const chave = await chaveSessao();

        if (!ativo) return;

        const registro = lerPendencia(chave);

        chaveLocal.current = chave;

        setPendencia(registro);
        setSessaoPronta(true);

      } catch {

        if (ativo) {

          setSessaoPronta(false);

          setMensagem(
            "Não foi possível verificar a sessão ou as confirmações pendentes."
          );

        }

      }

    }

    void carregarSessao();

    function armazenamento(evento: StorageEvent) {

      if (
        evento.key === null ||
        evento.key === chaveLocal.current
      ) {

        try {

          if (chaveLocal.current) {

            setPendencia(
              lerPendencia(chaveLocal.current)
            );

          }

        } catch {

          setSessaoPronta(false);

          setMensagem(
            "Registro de confirmação pendente inválido."
          );

        }

      }

    }

    window.addEventListener(
      "storage",
      armazenamento
    );

    return () => {

      ativo = false;

      window.removeEventListener(
        "storage",
        armazenamento
      );

    };

  }, []);

  useEffect(() => {

    setPreparacao(null);
    setAceitou(false);

  }, [
    props.arquivo,
    props.previaValida,
    props.quantidade,
    props.inclusoes,
    props.atualizacoes,
    props.inalterados,
  ]);

  useEffect(() => {

    setConfirmado(null);
    setMensagem("");

  }, [props.arquivo]);

  async function executar(
    operacao: () => Promise<void>
  ) {

    if (travaLocal.current) return;

    travaLocal.current = true;

    setOcupado(true);
    setMensagem("");

    props.aoAlterarOcupacao(true);

    try {

      await comTravaConfirmacao(operacao);

    } catch (erro) {

      setMensagem(
        erro instanceof Error
          ? erro.message
          : "Operação RH0034 indisponível."
      );

    } finally {

      travaLocal.current = false;

      setOcupado(false);

      propsAtuais.current.aoAlterarOcupacao(false);

    }

  }

  async function validarSessaoAtual() {

    const atual = await chaveSessao();

    if (
      !chaveLocal.current ||
      atual !== chaveLocal.current
    ) {

      setSessaoPronta(false);
      setPreparacao(null);
      setAceitou(false);

      throw new Error(
        "Identidade alterada. Recarregue a página."
      );

    }

    return atual;
  }

  async function preparar() {

    const arquivo = props.arquivo;

    if (
      !arquivo ||
      !props.previaValida ||
      props.analisando ||
      !sessaoPronta ||
      pendencia
    ) return;

    const previa = {

      quantidade: props.quantidade,

      inseridos: props.inclusoes,

      atualizados: props.atualizacoes,

      inalterados: props.inalterados,

    };

    await executar(async () => {

      setPreparacao(null);
      setConfirmado(null);
      setAceitou(false);

      const chave = await validarSessaoAtual();

      if (
        localStorage.getItem(LEGADO) !== null ||
        lerPendencia(chave) !== null
      ) {

        throw new Error(
          "Existe uma confirmação pendente. Consulte a conciliação."
        );

      }

      const hash = await hashArquivo(arquivo);

      const d = await enviar(
        "preparar",
        arquivo
      );

      await validarSessaoAtual();

      const referencia =
        interpretarReferencia(d);

      const c = objeto(d.comparacao);

      const quantidade = inteiro(d.quantidade);

      const inseridos =
        inteiro(c.inclusoesPotenciais);

      const atualizados =
        inteiro(c.atualizacoes);

      const inalterados =
        inteiro(c.semAlteracoes);

      if (
        d.estado !== "preparada" ||
        d.gravacaoExecutada !== false ||
        d.coberturaGlobalVerificada !== false ||
        d.reenvioAutomaticoPermitido !== false ||
        typeof d.confirmacaoDisponivel !== "boolean" ||
        referencia.arquivoSha256 !== hash ||
        typeof d.comprovante !== "string" ||
        d.comprovante.length > 4096 ||
        !/^[A-Za-z0-9_-]+\.[a-f0-9]{64}$/.test(
          d.comprovante
        ) ||
        typeof d.expiraEm !== "number" ||
        !Number.isSafeInteger(d.expiraEm) ||
        d.expiraEm <= Date.now() ||
        quantidade <= 0 ||
        quantidade !== previa.quantidade ||
        quantidade !== inseridos + atualizados + inalterados ||
        inseridos !== previa.inseridos ||
        atualizados !== previa.atualizados ||
        inalterados !== previa.inalterados ||
        c.bloqueados !== 0 ||
        c.conflitosManuais !== 0 ||
        propsAtuais.current.arquivo !== arquivo ||
        !propsAtuais.current.previaValida
      ) {

        throw new Error(
          "A preparação diverge da prévia. Analise novamente."
        );

      }

      setPreparacao({

        ...referencia,

        comprovante: d.comprovante,

        expiraEm: d.expiraEm,

        confirmacaoDisponivel:
          d.confirmacaoDisponivel,

        quantidade,
        inseridos,
        atualizados,
        inalterados,

        arquivo,

        chaveLocal: chave,

      });

      setAgora(Date.now());

    });

  }

  async function confirmar() {

    const p = preparacao;

    if (
      !p ||
      !aceitou ||
      !p.confirmacaoDisponivel ||
      !sessaoPronta ||
      pendencia ||
      props.analisando ||
      !props.previaValida ||
      p.arquivo !== props.arquivo ||
      Date.now() >= p.expiraEm
    ) return;

    await executar(async () => {

      const chave = await validarSessaoAtual();

      if (
        chave !== p.chaveLocal ||
        localStorage.getItem(LEGADO) !== null ||
        lerPendencia(chave) !== null ||
        Date.now() >= p.expiraEm ||
        propsAtuais.current.arquivo !== p.arquivo ||
        propsAtuais.current.analisando ||
        !propsAtuais.current.previaValida ||
        propsAtuais.current.quantidade !== p.quantidade ||
        propsAtuais.current.inclusoes !== p.inseridos ||
        propsAtuais.current.atualizacoes !== p.atualizados ||
        propsAtuais.current.inalterados !== p.inalterados
      ) {

        throw new Error(
          "Confirmação bloqueada. Verifique a preparação."
        );

      }

      const referencia: Referencia = {

        preparacaoId: p.preparacaoId,

        arquivoSha256: p.arquivoSha256,

      };

      const registro =
        JSON.stringify(referencia);

      // Registrar antes de enviar qualquer pedido
      // de gravacao. Nao persistir XLSX ou HMAC.

      localStorage.setItem(
        chave,
        registro
      );

      setPendencia(referencia);

      if (
        localStorage.getItem(chave) !== registro
      ) {

        throw new Error(
          "Não foi possível preservar a referência da confirmação."
        );

      }

      setPreparacao(null);
      setAceitou(false);

      try {

        const dados = await enviar(

          "confirmar",

          p.arquivo,

          p.comprovante

        );

        if (
          dados.gravacaoExecutada !== true
        ) {

          throw new Error(
            "Gravação não comprovada."
          );

        }

        const resultado =
          interpretarConfirmacao(
            dados,
            referencia
          );

        if (
          resultado.quantidade !== p.quantidade ||
          resultado.inseridos !== p.inseridos ||
          resultado.atualizados !== p.atualizados ||
          resultado.inalterados !== p.inalterados
        ) {

          throw new Error(
            "Resultado divergente da preparação."
          );

        }

        await validarSessaoAtual();

        if (
          localStorage.getItem(chave) !== registro
        ) {

          throw new Error(
            "Referência local alterada."
          );

        }

        localStorage.removeItem(chave);

        setPendencia(null);
        setConfirmado(resultado);

        propsAtuais.current.aoConfirmar();

      } catch {

        // Nao apagar a referencia apos falha
        // de rede ou resposta ambigua.

        throw new Error(
          "Resultado não comprovado. Consulte a conciliação antes de qualquer nova importação. Não reenvie a planilha."
        );

      }

    });

  }

  async function conciliar() {

    if (!sessaoPronta) return;

    await executar(async () => {

      const chave = await validarSessaoAtual();

      const original =
        localStorage.getItem(chave);

      if (original === null) {

        setPendencia(null);

        throw new Error(
          "Nenhuma confirmação pendente localizada neste navegador."
        );

      }

      const referencia =
        interpretarReferencia(
          JSON.parse(original)
        );

      const dados =
        await enviar(
          "conciliar",
          referencia
        );

      await validarSessaoAtual();

      if (
        dados.estado === "nao_localizada" &&
        dados.confirmacaoComprovada === false &&
        dados.reenvioAutomaticoPermitido === false
      ) {

        setMensagem(
          "A confirmação ainda não foi localizada. O resultado permanece desconhecido. Não reenvie automaticamente."
        );

        return;

      }

      const resultado =
        interpretarConfirmacao(
          dados,
          referencia
        );

      if (
        localStorage.getItem(chave) !== original
      ) {

        throw new Error(
          "Referência de conciliação alterada."
        );

      }

      localStorage.removeItem(chave);

      setPendencia(null);
      setPreparacao(null);
      setAceitou(false);
      setConfirmado(resultado);

      propsAtuais.current.aoConfirmar();

    });

  }

  const segundos = preparacao

    ? Math.max(
        0,
        Math.ceil(
          (preparacao.expiraEm - agora) / 1000
        )
      )

    : 0;

  return (

    <div className="painel">

      <h3>Confirmação da importação RH0034</h3>

      {mensagem && (
        <p role="alert">{mensagem}</p>
      )}

      {pendencia && (

        <div role="status">

          <h4>Confirmação pendente de conciliação</h4>

          <p>
            Existe uma solicitação cujo resultado
            ainda precisa ser comprovado.
            Não reenvie a planilha.
          </p>

          <button
            className="botao botao-secundario"
            type="button"
            disabled={ocupado || !sessaoPronta}
            onClick={() => void conciliar()}
          >
            {ocupado
              ? "Consultando..."
              : "Consultar conciliação"}
          </button>

        </div>

      )}

      {confirmado && (

        <div role="status">

          <h4>Importação confirmada</h4>

          <p>
            <strong>Incluídos:</strong>{" "}
            {confirmado.inseridos}
          </p>

          <p>
            <strong>Atualizados:</strong>{" "}
            {confirmado.atualizados}
          </p>

          <p>
            <strong>Sem alterações:</strong>{" "}
            {confirmado.inalterados}
          </p>

          <p>
            <strong>Identificador:</strong>{" "}
            {confirmado.importacaoId}
          </p>

          <p>
            Resultado comprovado pelo servidor.
            A atualização da consulta de colaboradores foi solicitada.
          </p>

        </div>

      )}

      {!pendencia && props.previaValida && (

        <button
          className="botao botao-secundario"
          type="button"
          disabled={
            ocupado ||
            props.analisando ||
            !sessaoPronta ||
            !props.arquivo ||
            !!confirmado
          }
          onClick={() => void preparar()}
        >

          {ocupado
            ? "Processando..."
            : preparacao
              ? "Renovar preparação"
              : "Preparar importação"}

        </button>

      )}

      {preparacao && !pendencia && (

        <div role="status">

          <h4>Importação preparada</h4>

          <p>
            <strong>Inclusões potenciais:</strong>{" "}
            {preparacao.inseridos}
          </p>

          <p>
            <strong>Atualizações:</strong>{" "}
            {preparacao.atualizados}
          </p>

          <p>
            <strong>Sem alterações:</strong>{" "}
            {preparacao.inalterados}
          </p>

          <p>
            <strong>Validade:</strong>{" "}
            {expirado
              ? "Preparação expirada"
              : `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, "0")}`}
          </p>

          <p>
            Nenhum dado foi gravado durante
            a preparação.
          </p>

          {!preparacao.confirmacaoDisponivel && (

            <p>
              A gravação está desabilitada
              neste ambiente.
            </p>

          )}

          <label>

            <input
              type="checkbox"
              checked={aceitou}
              disabled={
                ocupado ||
                expirado ||
                !sessaoPronta ||
                !preparacao.confirmacaoDisponivel
              }
              onChange={e =>
                setAceitou(e.target.checked)
              }
            />{" "}

            Revisei a preparação e autorizo
            a confirmação deste lote.

          </label>

          <div className="controles">

            <button
              className="botao"
              type="button"
              disabled={
                ocupado ||
                expirado ||
                !aceitou ||
                !sessaoPronta ||
                !preparacao.confirmacaoDisponivel ||
                !props.previaValida ||
                preparacao.arquivo !== props.arquivo
              }
              onClick={() => void confirmar()}
            >

              {ocupado
                ? "Confirmando..."
                : "Confirmar importação"}

            </button>

          </div>

        </div>

      )}

    </div>

  );

}
