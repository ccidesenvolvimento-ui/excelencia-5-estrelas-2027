"use client";

import {
  comTravaConfirmacao,
} from "@/lib/isolamento-confirmacao-interface";


import {
  useEffect,
  useRef,
  useState,
} from "react";

type Tipo = "acidentes" | "advertencias";

type Filial = {
  id: string;
  empresa_id: string;
  codigo: string;
  nome: string;
};

type Catalogo = {
  tipos: Tipo[];
  filiais: Filial[];
};

type Preparacao = {
  preparacaoId: string;
  expiraEm: string;
  quantidade: number;
  totalParticipantes: number;
  persistenciaConfirmada: true;
  fonteFechada: false;
  gravacaoExecutada: false;
};

type Recibo = {
  preparacaoId: string;
  estado?: string;
  fonteFechada?: boolean;
  competenciaFechada?: boolean;
  notasInseridas?: number;
  totalPenalizados?: number;
  gravacaoExecutada?: boolean;
  resultadoDefinitivo?: boolean;
};

type Sessao = {
  autenticado: boolean;
  administrador: boolean;
  escopoArmazenamento: string;
  permissoes: string[];
};

const BASE = "/api/importacoes/seguranca";

const MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const MESES = [
  "Janeiro", "Fevereiro", "Março", "Abril",
  "Maio", "Junho", "Julho", "Agosto",
  "Setembro", "Outubro", "Novembro", "Dezembro",
];

const HABILITADA =
  process.env.NEXT_PUBLIC_EXCELENCIA_SEGURANCA_ENABLED === "true";

function nomeTipo(tipo: Tipo) {
  return tipo === "acidentes"
    ? "Acidentes"
    : "Advertências";
}

async function consultar<T>(
  rota: string,
  opcoes: RequestInit = {}
): Promise<T> {

  const resposta = await fetch(rota, {
    ...opcoes,
    credentials: "same-origin",
    cache: "no-store",
  });

  const dados = await resposta.json().catch(() => null);

  if (!resposta.ok || !dados) {
    throw new Error(
      typeof dados?.erro === "string"
        ? dados.erro
        : "Não foi possível concluir a operação."
    );
  }

  return dados as T;

}

export default function SegurancaOperacional() {

  const [sessao, setSessao] = useState<Sessao | null>(null);
  const [aberto, setAberto] = useState(false);

  const [catalogo, setCatalogo] =
    useState<Catalogo | null>(null);

  const [tipo, setTipo] = useState<Tipo>("acidentes");
  const [filialId, setFilialId] = useState("");
  const [mes, setMes] = useState("01");

  const [arquivo, setArquivo] =
    useState<File | null>(null);

  const [preparacao, setPreparacao] =
    useState<Preparacao | null>(null);

  const [recibo, setRecibo] =
    useState<Recibo | null>(null);

  const [pendente, setPendente] = useState("");

  const [declaracao, setDeclaracao] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState("");

  const [agora, setAgora] = useState(Date.now());

  const trava = useRef(false);

  const dialogo = useRef<HTMLDialogElement>(null);
  const seletorArquivo = useRef<HTMLInputElement>(null);
  const botaoAbrir = useRef<HTMLButtonElement>(null);

  const chave = sessao?.escopoArmazenamento
    ? `excelencia:seguranca:pendente:v1:${sessao.escopoArmazenamento}`
    : "";

  const segundos = preparacao
    ? Math.max(
        0,
        Math.ceil(
          (Date.parse(preparacao.expiraEm) - agora) / 1000
        )
      )
    : 0;

  const autorizado = Boolean(
    HABILITADA &&
    sessao?.autenticado &&
    !sessao.administrador &&
    sessao.permissoes.includes("Importações:Visualizar") &&
    (
      sessao.permissoes.includes("importar:acidentes") ||
      sessao.permissoes.includes("importar:advertencias")
    )
  );

  useEffect(() => {

    if (!HABILITADA) return;

    let ativo = true;

    consultar<Sessao>("/api/auth/piloto/sessao")
      .then(dados => {
        if (
          ativo &&
          dados.autenticado === true &&
          Array.isArray(dados.permissoes) &&
          /^[a-f0-9]{64}$/.test(dados.escopoArmazenamento)
        ) {
          setSessao(dados);
        }
      })
      .catch(() => {
        if (ativo) setSessao(null);
      });

    return () => { ativo = false; };

  }, []);

  useEffect(() => {

    if (!chave) return;

    try {

      const id = localStorage.getItem(chave);

      setPendente(
        id && /^[a-f0-9]{32}$/.test(id)
          ? id
          : ""
      );

    } catch {
      setMensagem(
        "Armazenamento indisponível. Não será possível confirmar com segurança."
      );
    }

  }, [chave]);

  useEffect(() => {

    if (!chave) return;

    function sincronizar(evento: StorageEvent) {

      if (
        evento.key !== chave &&
        evento.key !== null
      ) return;

      try {

        const id = localStorage.getItem(chave);

        setPendente(
          id && /^[a-f0-9]{32}$/.test(id)
            ? id
            : ""
        );

      } catch {

        setMensagem(
          "Não foi possível sincronizar as confirmações."
        );

      }

    }

    window.addEventListener(
      "storage",
      sincronizar
    );

    return () => window.removeEventListener(
      "storage",
      sincronizar
    );

  }, [chave]);


  useEffect(() => {

    if (!aberto || !dialogo.current) return;

    const elemento = dialogo.current;

    if (!elemento.open) elemento.showModal();

    const anterior = document.body.style.overflow;

    document.body.style.overflow = "hidden";

    return () => {

      if (elemento.open) elemento.close();

      document.body.style.overflow = anterior;

      botaoAbrir.current?.focus();

    };

  }, [aberto]);

  useEffect(() => {

    if (!aberto) return;

    const timer = window.setInterval(
      () => setAgora(Date.now()),
      1000
    );

    return () => window.clearInterval(timer);

  }, [aberto]);

  function limparPreparacao() {

    setPreparacao(null);
    setDeclaracao(false);
    setRecibo(null);
    setMensagem("");

  }

  function limparArquivo() {

    setArquivo(null);

    if (seletorArquivo.current) {
      seletorArquivo.current.value = "";
    }

    limparPreparacao();

  }

  function selecionarArquivo(novo: File | null) {

    if (trava.current || pendente) return;

    limparPreparacao();

    if (
      novo &&
      (
        !/\.xlsx$/i.test(novo.name) ||
        novo.size < 4 ||
        novo.size > 10 * 1024 * 1024
      )
    ) {

      setArquivo(null);

      if (seletorArquivo.current) {
        seletorArquivo.current.value = "";
      }

      setMensagem(
        "Selecione um arquivo XLSX válido de até 10 MB."
      );

      return;

    }

    setArquivo(novo);

  }

  async function executar(operacao: () => Promise<void>) {

    if (trava.current) return;

    trava.current = true;

    setOcupado(true);
    setMensagem("");

    try {

      await operacao();

    } catch (erro) {

      setMensagem(
        erro instanceof Error
          ? erro.message
          : "Operação indisponível."
      );

    } finally {

      trava.current = false;
      setOcupado(false);

    }

  }

  function abrir() {

    if (!autorizado || trava.current) return;

    setAberto(true);

    void executar(async () => {

      const dados = await consultar<Catalogo>(
        `${BASE}/contexto`
      );

      if (
        !Array.isArray(dados.tipos) ||
        !Array.isArray(dados.filiais) ||
        dados.tipos.length === 0 ||
        dados.filiais.length === 0
      ) {
        throw new Error("Nenhuma fonte ou filial autorizada.");
      }

      setCatalogo(dados);

      setTipo(dados.tipos[0]);
      setFilialId(dados.filiais[0].id);

    });

  }

  function fechar() {

    if (trava.current) return;

    limparArquivo();
    setAberto(false);

  }

  async function preparar() {

    if (
      !arquivo ||
      !catalogo ||
      pendente ||
      recibo ||
      !catalogo.tipos.includes(tipo)
    ) return;

    const filial = catalogo.filiais.find(
      f => f.id === filialId
    );

    if (!filial) return;

    await executar(async () => {

      setPreparacao(null);
      setDeclaracao(false);

      const parametros = new URLSearchParams({
        tipo,
        empresaId: filial.empresa_id,
        filialId: filial.id,
        competencia: `2027-${mes}-01`,
        arquivo: arquivo.name,
      });

      const dados = await consultar<Preparacao>(
        `${BASE}/preparar?${parametros}`,
        {
          method: "POST",
          headers: { "Content-Type": MIME },
          body: arquivo,
        }
      );

      if (
        dados.persistenciaConfirmada !== true ||
        dados.fonteFechada !== false ||
        dados.gravacaoExecutada !== false ||
        !/^[a-f0-9]{32}$/.test(dados.preparacaoId) ||
        !Number.isSafeInteger(dados.quantidade) ||
        dados.quantidade < 0 ||
        !Number.isSafeInteger(dados.totalParticipantes) ||
        dados.totalParticipantes < 1 ||
        !Number.isFinite(Date.parse(dados.expiraEm)) ||
        Date.parse(dados.expiraEm) <= Date.now()
      ) {
        throw new Error("Preparação inconsistente.");
      }

      setAgora(Date.now());

      setPreparacao(dados);

    });

  }

  function removerPendencia() {

    if (!chave) {
      throw new Error("Sessão de armazenamento indisponível.");
    }

    localStorage.removeItem(chave);

    setPendente("");

  }

  async function confirmar() {

    if (
      !preparacao ||
      !arquivo ||
      !declaracao ||
      pendente ||
      recibo ||
      segundos === 0 ||
      !chave ||
      !window.isSecureContext ||
      typeof navigator.locks?.request !== "function"
    ) return;

    await executar(async () => {

      await comTravaConfirmacao(async () => {

      if (localStorage.getItem(chave) !== null) {

        throw new Error(
          "Existe uma confirmação pendente. Consulte o resultado antes de continuar."
        );

      }


      if (Date.parse(preparacao.expiraEm) <= Date.now()) {
        throw new Error("Preparação expirada.");
      }

      const id = preparacao.preparacaoId;

      // Persistir somente o identificador antes
      // de enviar a confirmacao. Nunca guardar HMAC.

      localStorage.setItem(chave, id);

      if (localStorage.getItem(chave) !== id) {
        throw new Error("Não foi possível proteger a confirmação.");
      }

      setPendente(id);

      const parametros = new URLSearchParams({
        preparacaoId: id,
        arquivo: arquivo.name,
        declaracao: "true",
      });

      try {

        const dados = await consultar<Recibo>(
          `${BASE}/confirmar?${parametros}`,
          {
            method: "POST",
            headers: { "Content-Type": MIME },
            body: arquivo,
          }
        );

        if (
          dados.preparacaoId !== id ||
          dados.gravacaoExecutada !== true ||
          dados.fonteFechada !== true ||
          typeof dados.competenciaFechada !== "boolean" ||
          !Number.isSafeInteger(dados.notasInseridas)
        ) {
          throw new Error("Recibo inconsistente.");
        }

        setRecibo(dados);
        setPreparacao(null);
        setDeclaracao(false);

        removerPendencia();

      } catch {

        throw new Error(
          "Resultado da confirmação não verificado. Consulte o resultado antes de iniciar outra importação."
        );

      }

      });
    });

  }

  async function conciliar() {

    if (!pendente) return;

    await executar(async () => {

      const dados = await consultar<Recibo>(
        `${BASE}/conciliar?${new URLSearchParams({
          preparacaoId: pendente,
        })}`,
        { method: "POST" }
      );

      if (dados.preparacaoId !== pendente) {
        throw new Error("Resultado inconsistente.");
      }

      if (
        dados.estado === "confirmada" &&
        dados.resultadoDefinitivo === true &&
        dados.fonteFechada === true &&
        dados.gravacaoExecutada === true
      ) {

        setRecibo(dados);
        setPreparacao(null);
        setDeclaracao(false);

        removerPendencia();

        return;

      }

      if (dados.estado === "expirada") {

        setMensagem(
          "Preparação expirada sem confirmação registrada. Solicite a revisão do responsável antes de realizar outra importação."
        );

        return;

      }

      if (dados.estado === "pendente") {

        setMensagem(
          "Confirmação ainda não localizada. Não reenvie o arquivo. Consulte novamente ou solicite suporte."
        );

        return;

      }

      throw new Error("Resultado não conclusivo.");

    });

  }

  if (!autorizado) return null;

  const bloqueado =
    ocupado || Boolean(pendente) || recibo !== null;

  return (
    <section className="painel seguranca-operacional">

      <div className="seguranca-cabecalho">
        <div>
          <div className="eyebrow">PILAR SEGURANÇA</div>
          <h2>Acidentes e advertências</h2>
          <p className="texto-muted">
            Importe os relatórios mensais por filial.
            As notas são geradas após o fechamento das duas fontes.
          </p>
        </div>

        <button
          ref={botaoAbrir}
          type="button"
          className="botao"
          onClick={abrir}
        >
          {pendente
            ? "Consultar confirmação"
            : "Importar Segurança"}
        </button>
      </div>

      {aberto && (
        <dialog
          ref={dialogo}
          className="seguranca-modal"
          aria-labelledby="seguranca-titulo"
          onCancel={evento => {
            evento.preventDefault();
            fechar();
          }}
        >

          <header className="seguranca-modal-header">

            <div>
              <div className="eyebrow">
                IMPORTAÇÃO OPERACIONAL
              </div>
              <h2 id="seguranca-titulo">
                Importar Segurança
              </h2>
              <p className="texto-muted">
                Fechamento mensal por filial
              </p>
            </div>

            <button
              type="button"
              className="seguranca-fechar"
              aria-label="Fechar importação"
              disabled={ocupado}
              onClick={fechar}
            >
              ×
            </button>

          </header>

          {catalogo && !recibo && !pendente && (
            <>
              <div className="seguranca-tipos">
                {catalogo.tipos.map(item => (
                  <button
                    key={item}
                    type="button"
                    className={
                      "seguranca-tipo" +
                      (tipo === item ? " selecionado" : "")
                    }
                    aria-pressed={tipo === item}
                    disabled={bloqueado}
                    onClick={() => {
                      setTipo(item);
                      limparArquivo();
                    }}
                  >
                    <strong>{nomeTipo(item)}</strong>
                    <span>
                      {item === "acidentes"
                        ? "Relatório de acidentes"
                        : "Relatório de advertências"}
                    </span>
                  </button>
                ))}
              </div>

              <div className="seguranca-campos">

                <div className="campo">
                  <label htmlFor="seguranca-filial">
                    Filial
                  </label>
                  <select
                    id="seguranca-filial"
                    value={filialId}
                    disabled={bloqueado}
                    onChange={evento => {
                      setFilialId(evento.target.value);
                      limparPreparacao();
                    }}
                  >
                    {catalogo.filiais.map(f => (
                      <option key={f.id} value={f.id}>
                        {f.codigo} — {f.nome}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="campo">
                  <label htmlFor="seguranca-mes">
                    Competência
                  </label>
                  <select
                    id="seguranca-mes"
                    value={mes}
                    disabled={bloqueado}
                    onChange={evento => {
                      setMes(evento.target.value);
                      limparPreparacao();
                    }}
                  >
                    {MESES.map((nome, indice) => (
                      <option
                        key={nome}
                        value={String(indice + 1).padStart(2, "0")}
                      >
                        {nome} / 2027
                      </option>
                    ))}
                  </select>
                </div>

              </div>

              <div className="seguranca-upload">
                <strong>Planilha oficial de {nomeTipo(tipo)}</strong>
                <span>Formato XLSX · Até 10 MB</span>

                <input
                  ref={seletorArquivo}
                  type="file"
                  accept=".xlsx"
                  aria-label="Selecionar planilha de Segurança"
                  disabled={bloqueado}
                  onChange={evento =>
                    selecionarArquivo(
                      evento.target.files?.[0] ?? null
                    )
                  }
                />

                {arquivo && (
                  <button
                    type="button"
                    className="botao botao-claro"
                    disabled={bloqueado}
                    onClick={limparArquivo}
                  >
                    Remover arquivo
                  </button>
                )}
              </div>

              <div className="linha-acoes">
                <a
                  className="botao botao-secundario"
                  href={
                    tipo === "acidentes"
                      ? "/modelos/Modelo_Seguranca_Acidentes_2027.xlsx"
                      : "/modelos/Modelo_Seguranca_Advertencias_2027.xlsx"
                  }
                  download
                >
                  Baixar modelo
                </a>

                <button
                  type="button"
                  className="botao"
                  disabled={
                    bloqueado ||
                    !arquivo ||
                    !filialId ||
                    preparacao !== null
                  }
                  onClick={() => void preparar()}
                >
                  {ocupado && !preparacao
                    ? "Analisando..."
                    : "Analisar planilha"}
                </button>
              </div>

            </>
          )}

          {preparacao && !pendente && !recibo && (
            <section className="seguranca-previa">

              <h3>Preparação validada</h3>

              <div className="seguranca-numeros">
                <div>
                  <span>Ocorrências</span>
                  <strong>{preparacao.quantidade}</strong>
                </div>
                <div>
                  <span>Participantes</span>
                  <strong>{preparacao.totalParticipantes}</strong>
                </div>
              </div>

              <p className="texto-muted">
                {nomeTipo(tipo)} · {MESES[Number(mes) - 1]}/2027
                {" · "}
                {catalogo?.filiais.find(
                  f => f.id === filialId
                )?.nome}
              </p>

              <p className="texto-muted">
                Validade restante:{" "}
                {Math.floor(segundos / 60)}m{" "}
                {String(segundos % 60).padStart(2, "0")}s.
              </p>

              {preparacao.quantidade === 0 && (
                <p className="texto-alerta">
                  Relatório sem ocorrências. Confirme somente
                  se a fonte estiver completa.
                </p>
              )}

              <label className="seguranca-declaracao">
                <input
                  type="checkbox"
                  checked={declaracao}
                  disabled={bloqueado || segundos === 0}
                  onChange={evento =>
                    setDeclaracao(evento.target.checked)
                  }
                />
                Declaro que o relatório contém todas as ocorrências
                aplicáveis à competência e à filial selecionadas,
                e autorizo o encerramento desta fonte.
              </label>

              <p className="texto-alerta">
                O encerramento não permite reimportação direta.
                Nenhuma nota foi gravada nesta preparação.
              </p>

              <div className="linha-acoes">
                <button
                  type="button"
                  className="botao"
                  disabled={
                    bloqueado ||
                    !declaracao ||
                    segundos === 0
                  }
                  onClick={() => void confirmar()}
                >
                  Confirmar fechamento
                </button>

                <button
                  type="button"
                  className="botao botao-claro"
                  disabled={bloqueado}
                  onClick={limparPreparacao}
                >
                  Descartar preparação
                </button>
              </div>

            </section>
          )}

          {pendente && (
            <section className="seguranca-previa">
              <h3>Confirmação em conciliação</h3>
              <p className="texto-alerta">
                Não reenvie o arquivo até verificar o resultado.
              </p>
              <button
                type="button"
                className="botao"
                disabled={ocupado}
                onClick={() => void conciliar()}
              >
                {ocupado ? "Consultando..." : "Consultar resultado"}
              </button>
            </section>
          )}

          {recibo && (
            <section className="seguranca-previa">
              <h3 className="texto-sucesso">
                Fonte encerrada com sucesso
              </h3>
              <p>
                {recibo.competenciaFechada
                  ? "As duas fontes foram encerradas. As notas de Segurança foram geradas."
                  : "Aguardando o encerramento da outra fonte de Segurança."}
              </p>
              <p>
                Notas geradas:{" "}
                <strong>{recibo.notasInseridas ?? 0}</strong>
              </p>
              <button
                type="button"
                className="botao"
                disabled={ocupado || Boolean(pendente)}
                onClick={fechar}
              >
                Concluir
              </button>
            </section>
          )}

          {mensagem && (
            <p
              role="alert"
              className="seguranca-mensagem"
            >
              {mensagem}
            </p>
          )}

          <footer className="seguranca-rodape">
            Ambiente piloto de homologação.
            Utilize exclusivamente dados fictícios.
          </footer>

        </dialog>
      )}

    </section>
  );

}
