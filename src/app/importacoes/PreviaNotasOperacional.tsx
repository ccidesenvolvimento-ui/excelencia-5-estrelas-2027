"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  avaliarConfirmacaoInterface,
  interpretarConfirmacaoInterface,
  interpretarConciliacaoInterface,
  interpretarPendenciaConfirmacao,
  type ComprovanteConfirmacao,
} from "@/lib/contrato-confirmacao-interface";
import { BlocoTitulo, Cabecalho } from "@/components/Elementos";
import { modelos } from "@/lib/modelos";

import {
  interpretarEscopoSessao,
  comTravaConfirmacao,
} from "@/lib/isolamento-confirmacao-interface";

const TIPOS = [
  "produtividade",
  "dirigibilidade",
  "jornada",
  "treinamentos",
] as const;

type Tipo = (typeof TIPOS)[number];

type Resultado = {
  tipo: string;
  total: number;
  validos: number;
  invalidos: number;
  erros: Array<{
    linha: number;
    problemas: string[];
  }>;
  errosOmitidos: number;
  podeConfirmar: false;
  gravacaoExecutada: false;
  aviso: string;
  comparacaoNotas: {
    total: number;
    novasPotenciais: number;
    inalteradas: number;
    conflitos: number;
    protegidasPorAjuste: number;
    erros: Array<{
      competencia: string | null;
      problemas: string[];
    }>;
    errosOmitidos: number;
    coberturaGlobalVerificada: false;
    podeGravar: false;
    gravacaoExecutada: false;
  };
  conciliacao: {
    total: number;
    conciliados: number;
    bloqueados: number;
    erros: Array<{
      linha: number;
      problemas: string[];
    }>;
    errosOmitidos: number;
    coberturaGlobalVerificada: false;
    podeGravar: false;
    gravacaoExecutada: false;
  };
};

type Preparacao = {
  tipo: string;
  quantidade: number;
  novasPotenciais: number;
  sha256: string;
  integridadeLocalVerificada: true;
  coberturaGlobalVerificada: false;
  necessitaRevalidacaoTransacional: true;
  podeConfirmar: false;
  gravacaoExecutada: false;
  preparacaoId?: string;
  expiraEm?: number;
  persistenciaConfirmada?: true;
};

const MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const CHAVE_PENDENCIA_LEGADA =
  "excelencia2027.confirmacao-notas-pendente.v1";

const AMBIENTE_PILOTO =
  process.env.NEXT_PUBLIC_EXCELENCIA_LOGIN_PILOTO_ENABLED === "true";

const CONFIRMACAO_PILOTO =
  AMBIENTE_PILOTO &&
  process.env.NEXT_PUBLIC_EXCELENCIA_CONFIRMACAO_PILOTO_ENABLED === "true";

const AMBIENTE_TESTE =
  AMBIENTE_PILOTO
    ? CONFIRMACAO_PILOTO
    : process.env.NEXT_PUBLIC_EXCELENCIA_CONFIRMACAO_CI_ENABLED === "true";

export default function PreviaNotasOperacional() {
  const [tipo, setTipo] = useState<Tipo>("produtividade");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [preparando, setPreparando] = useState(false);
  const [preparacao, setPreparacao] =
    useState<Preparacao | null>(null);
  const [erroPreparacao, setErroPreparacao] =
    useState("");

  const [confirmando, setConfirmando] = useState(false);
  const [ciencia, setCiencia] = useState(false);
  const [agora, setAgora] = useState(0);

  const [comprovante, setComprovante] =
    useState<ComprovanteConfirmacao | null>(null);

  const [erroConfirmacao, setErroConfirmacao] = useState("");
  const [necessitaConciliacao, setNecessitaConciliacao] =
    useState(false);

  const [armazenamentoVerificado, setArmazenamentoVerificado] =
    useState(false);

  const [referenciaPendente, setReferenciaPendente] =
    useState("");

  const [chaveUsuario, setChaveUsuario] =
    useState<string | null>(null);

  const confirmacaoEmCurso = useRef(false);
  const conciliacaoEmCurso = useRef(false);

  const [conciliando, setConciliando] = useState(false);
  const [mensagemConciliacao, setMensagemConciliacao] =
    useState("");

  const ocupado =
    carregando || preparando || confirmando || conciliando;

  const bloqueioImportacao =
    necessitaConciliacao || !armazenamentoVerificado;

  async function consultarChaveAutenticada() {

    if (!AMBIENTE_PILOTO) {
      return CHAVE_PENDENCIA_LEGADA;
    }

    const resposta = await fetch(
      "/api/auth/piloto/sessao",
      {
        credentials: "same-origin",
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      }
    );

    if (!resposta.ok) {
      throw new Error(
        "Sessão indisponível. Entre novamente."
      );
    }

    return interpretarEscopoSessao(
      await resposta.json()
    );
  }

  useEffect(() => {

    let ativo = true;
    let chave: string | null = null;

    setAgora(Date.now());

    function verificarPendencia() {

      if (!ativo || !chave) return;

      try {

        if (
          AMBIENTE_PILOTO &&
          localStorage.getItem(
            CHAVE_PENDENCIA_LEGADA
          ) !== null
        ) {
          setNecessitaConciliacao(true);
          setReferenciaPendente("");
          setArmazenamentoVerificado(false);

          setMensagemConciliacao(
            "Existe uma referência antiga sem proprietário " +
            "identificado. Solicite a conferência da equipe. " +
            "A referência foi preservada."
          );

          return;
        }

        const pendencia =
          localStorage.getItem(chave);

        setNecessitaConciliacao(
          pendencia !== null
        );

        setReferenciaPendente("");

        if (pendencia !== null) {

          try {

            const dados =
              interpretarPendenciaConfirmacao(
                JSON.parse(pendencia)
              );

            if (dados) {
              setReferenciaPendente(
                dados.preparacaoId
              );
            }

          } catch {
            // Marcador inválido permanece preservado.
          }
        }

        setArmazenamentoVerificado(true);

      } catch {

        setNecessitaConciliacao(true);
        setArmazenamentoVerificado(false);

        setMensagemConciliacao(
          "Armazenamento seguro indisponível."
        );
      }
    }

    async function inicializar() {

      try {

        if (
          AMBIENTE_PILOTO &&
          (
            !window.isSecureContext ||
            typeof navigator.locks?.request !== "function"
          )
        ) {
          throw new Error(
            "Proteção entre abas indisponível."
          );
        }

        const identificador =
          await consultarChaveAutenticada();

        if (!ativo) return;

        chave = identificador;

        setChaveUsuario(identificador);

        verificarPendencia();

      } catch {

        if (!ativo) return;

        setArmazenamentoVerificado(false);
        setNecessitaConciliacao(true);

        setMensagemConciliacao(
          "Não foi possível validar a sessão e o " +
          "armazenamento seguro. Entre novamente."
        );
      }
    }

    function armazenamentoAlterado(
      evento: StorageEvent
    ) {

      if (
        evento.key === chave ||
        evento.key === CHAVE_PENDENCIA_LEGADA ||
        evento.key === null
      ) {
        verificarPendencia();
      }
    }

    window.addEventListener(
      "storage",
      armazenamentoAlterado
    );

    const timer = window.setInterval(
      () => setAgora(Date.now()),
      1000
    );

    void inicializar();

    return () => {

      ativo = false;

      window.clearInterval(timer);

      window.removeEventListener(
        "storage",
        armazenamentoAlterado
      );
    };

  }, []);

  const estadoConfirmacao =
    avaliarConfirmacaoInterface(preparacao, {
      ambienteTesteAutorizado:
        AMBIENTE_TESTE && armazenamentoVerificado,
      cienciaResponsavel: ciencia,
      ocupado,
      confirmacaoAnterior: comprovante !== null,
      necessitaConciliacao,
      agora,
    });

  const segundosRestantes =
    preparacao?.expiraEm !== undefined
      ? Math.max(
          0,
          Math.ceil((preparacao.expiraEm - agora) / 1000)
        )
      : null;

  function limparEstadoConfirmacao() {
    setCiencia(false);
    setComprovante(null);
    setErroConfirmacao("");
  }

  const loteElegivel =
    resultado !== null &&
    resultado.total > 0 &&
    resultado.invalidos === 0 &&
    resultado.conciliacao.bloqueados === 0 &&
    resultado.conciliacao.conciliados === resultado.total &&
    resultado.comparacaoNotas.total === resultado.total &&
    resultado.comparacaoNotas.novasPotenciais === resultado.total &&
    resultado.comparacaoNotas.inalteradas === 0 &&
    resultado.comparacaoNotas.conflitos === 0 &&
    resultado.comparacaoNotas.protegidasPorAjuste === 0;

  async function analisar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();

    if (
      !arquivo ||
      ocupado ||
      bloqueioImportacao ||
      confirmacaoEmCurso.current
    ) return;

    limparEstadoConfirmacao();

    setResultado(null);
    setErro("");
    setPreparacao(null);
    setErroPreparacao("");

    if (
      !arquivo.name.toLowerCase().endsWith(".xlsx") ||
      arquivo.size === 0 ||
      arquivo.size > 10 * 1024 * 1024
    ) {
      setErro("Selecione um XLSX não vazio de até 10 MB.");
      return;
    }

    setCarregando(true);

    try {
      const resposta = await fetch(
        `${base}/api/importacoes/notas/previa?tipo=${encodeURIComponent(tipo)}`,
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            "Content-Type": MIME,
          },
          body: arquivo,
        }
      );

      const dados: unknown = await resposta.json();

      if (!resposta.ok) {
        const mensagem =
          dados &&
          typeof dados === "object" &&
          "erro" in dados &&
          typeof dados.erro === "string"
            ? dados.erro
            : "Falha na validação da planilha.";

        throw new Error(mensagem);
      }

      if (!dados || typeof dados !== "object") {
        throw new Error("Resposta inválida.");
      }

      const previa = dados as Partial<Resultado>;

      if (
        previa.tipo !== tipo ||
        !Number.isSafeInteger(previa.total) ||
        !Number.isSafeInteger(previa.validos) ||
        !Number.isSafeInteger(previa.invalidos) ||
        !Array.isArray(previa.erros) ||
        !Number.isSafeInteger(previa.errosOmitidos) ||
        previa.podeConfirmar !== false ||
        previa.gravacaoExecutada !== false ||
        !previa.conciliacao ||
        !previa.comparacaoNotas ||
        !Number.isSafeInteger(previa.comparacaoNotas.total) ||
        !Number.isSafeInteger(previa.comparacaoNotas.novasPotenciais) ||
        !Number.isSafeInteger(previa.comparacaoNotas.inalteradas) ||
        !Number.isSafeInteger(previa.comparacaoNotas.conflitos) ||
        !Number.isSafeInteger(previa.comparacaoNotas.protegidasPorAjuste) ||
        !Number.isSafeInteger(previa.comparacaoNotas.errosOmitidos) ||
        !Array.isArray(previa.comparacaoNotas.erros) ||
        previa.comparacaoNotas.coberturaGlobalVerificada !== false ||
        previa.comparacaoNotas.podeGravar !== false ||
        previa.comparacaoNotas.gravacaoExecutada !== false ||
        !Number.isSafeInteger(previa.conciliacao.total) ||
        !Number.isSafeInteger(previa.conciliacao.conciliados) ||
        !Number.isSafeInteger(previa.conciliacao.bloqueados) ||
        !Array.isArray(previa.conciliacao.erros) ||
        !Number.isSafeInteger(previa.conciliacao.errosOmitidos) ||
        previa.conciliacao.coberturaGlobalVerificada !== false ||
        previa.conciliacao.podeGravar !== false ||
        previa.conciliacao.gravacaoExecutada !== false
      ) {
        throw new Error("Prévia inconsistente.");
      }

      if (
        (previa.total ?? -1) < 0 ||
        (previa.validos ?? -1) < 0 ||
        (previa.invalidos ?? -1) < 0 ||
        (previa.errosOmitidos ?? -1) < 0 ||
        previa.total !==
          (previa.validos ?? 0) + (previa.invalidos ?? 0) ||
        previa.erros.length + (previa.errosOmitidos ?? 0) !==
          previa.invalidos ||
        !previa.erros.every(item =>
          item &&
          Number.isSafeInteger(item.linha) &&
          Array.isArray(item.problemas) &&
          item.problemas.every(p => typeof p === "string")
        )
      ) {
        throw new Error("Contagem ou formato dos erros inválido.");
      }

      if (
        previa.conciliacao.total !== previa.validos ||
        previa.conciliacao.conciliados < 0 ||
        previa.conciliacao.bloqueados < 0 ||
        previa.conciliacao.conciliados +
          previa.conciliacao.bloqueados !== previa.validos ||
        previa.conciliacao.errosOmitidos < 0 ||
        previa.conciliacao.erros.length +
          previa.conciliacao.errosOmitidos !==
          previa.conciliacao.bloqueados ||
        !previa.conciliacao.erros.every(item =>
          item &&
          Number.isSafeInteger(item.linha) &&
          Array.isArray(item.problemas) &&
          item.problemas.every(p => typeof p === "string")
        )
      ) {
        throw new Error("Conciliação inconsistente.");
      }

      if (
        previa.comparacaoNotas.total !==
          previa.conciliacao.conciliados ||
        previa.comparacaoNotas.novasPotenciais < 0 ||
        previa.comparacaoNotas.inalteradas < 0 ||
        previa.comparacaoNotas.conflitos < 0 ||
        previa.comparacaoNotas.protegidasPorAjuste < 0 ||
        previa.comparacaoNotas.novasPotenciais +
          previa.comparacaoNotas.inalteradas +
          previa.comparacaoNotas.conflitos !==
          previa.comparacaoNotas.total ||
        previa.comparacaoNotas.protegidasPorAjuste >
          previa.comparacaoNotas.conflitos ||
        previa.comparacaoNotas.errosOmitidos < 0 ||
        previa.comparacaoNotas.erros.length +
          previa.comparacaoNotas.errosOmitidos !==
          previa.comparacaoNotas.conflitos
      ) {
        throw new Error("Comparação de notas inconsistente.");
      }

      setResultado(previa as Resultado);
    } catch (falha) {
      setErro(
        falha instanceof Error
          ? falha.message
          : "Falha ao analisar a planilha."
      );
    } finally {
      setCarregando(false);
    }
  }

  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

  async function prepararImportacao() {
    if (
      !arquivo ||
      !loteElegivel ||
      ocupado ||
      !resultado ||
      bloqueioImportacao ||
      comprovante ||
      confirmacaoEmCurso.current
    ) {
      return;
    }

    limparEstadoConfirmacao();

    const quantidadeEsperada = resultado.total;

    setPreparacao(null);
    setErroPreparacao("");
    setPreparando(true);

    try {
      const parametros = new URLSearchParams({
        tipo,
        arquivo: arquivo.name,
      });

      const resposta = await fetch(
        `${base}/api/importacoes/notas/preparar?${parametros}`,
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            "Content-Type": MIME,
          },
          body: arquivo,
        }
      );

      const dados: unknown = await resposta.json();

      if (!resposta.ok) {
        throw new Error(
          dados &&
          typeof dados === "object" &&
          "erro" in dados &&
          typeof dados.erro === "string"
            ? dados.erro
            : "Não foi possível preparar a importação."
        );
      }

      if (!dados || typeof dados !== "object") {
        throw new Error("Resposta de preparação inválida.");
      }

      const p = dados as Partial<Preparacao>;

      if (
        p.tipo !== tipo ||
        p.quantidade !== quantidadeEsperada ||
        p.novasPotenciais !== quantidadeEsperada ||
        !Number.isSafeInteger(p.quantidade) ||
        typeof p.sha256 !== "string" ||
        !/^[a-f0-9]{64}$/.test(p.sha256) ||
        p.integridadeLocalVerificada !== true ||
        p.coberturaGlobalVerificada !== false ||
        p.necessitaRevalidacaoTransacional !== true ||
        p.podeConfirmar !== false ||
        p.gravacaoExecutada !== false
      ) {
        throw new Error(
          "Resposta de preparação inconsistente."
        );
      }

      if (p.persistenciaConfirmada === true) {
        if (
          typeof p.preparacaoId !== "string" ||
          !/^[a-f0-9]{32}$/.test(p.preparacaoId) ||
          typeof p.expiraEm !== "number" ||
          !Number.isSafeInteger(p.expiraEm) ||
          p.expiraEm <= Date.now()
        ) {
          throw new Error(
            "Preparação persistida inválida ou expirada."
          );
        }
      } else if (
        p.preparacaoId !== undefined ||
        p.expiraEm !== undefined ||
        p.persistenciaConfirmada !== undefined
      ) {
        throw new Error(
          "Estado de persistência inconsistente."
        );
      }

      setAgora(Date.now());
      setPreparacao(p as Preparacao);

    } catch (falha) {
      setErroPreparacao(
        falha instanceof Error
          ? falha.message
          : "Falha ao preparar a importação."
      );
    } finally {
      setPreparando(false);
    }
  }


  async function executarComIsolamento(
    executar: (chave: string) => Promise<void>
  ) {

    if (!AMBIENTE_PILOTO) {
      return executar(CHAVE_PENDENCIA_LEGADA);
    }

    if (!chaveUsuario || !armazenamentoVerificado) {
      throw new Error(
        "Armazenamento ainda não autorizado."
      );
    }

    const chaveEsperada = chaveUsuario;

    return comTravaConfirmacao(async () => {

      const chaveAtual =
        await consultarChaveAutenticada();

      if (chaveAtual !== chaveEsperada) {

        setArmazenamentoVerificado(false);

        throw new Error(
          "A identidade autenticada mudou. " +
          "Recarregue a página antes de continuar."
        );
      }

      if (
        localStorage.getItem(
          CHAVE_PENDENCIA_LEGADA
        ) !== null
      ) {

        setNecessitaConciliacao(true);
        setReferenciaPendente("");
        setArmazenamentoVerificado(false);

        throw new Error(
          "Existe uma referência antiga que precisa " +
          "ser conferida pela equipe responsável."
        );
      }

      return executar(chaveAtual);
    });
  }

  async function confirmarImportacao() {

    try {

      await executarComIsolamento(
        confirmarImportacaoIsolada
      );

    } catch (falha) {

      setErroConfirmacao(
        falha instanceof Error
          ? falha.message
          : "Não foi possível obter a trava segura."
      );
    }
  }

  async function confirmarImportacaoIsolada(
    CHAVE_PENDENCIA: string
  ) {

    if (
      !arquivo ||
      !preparacao ||
      preparacao.tipo !== tipo ||
      !preparacao.preparacaoId ||
      confirmacaoEmCurso.current ||
      bloqueioImportacao
    ) {
      return;
    }

    const avaliacao = avaliarConfirmacaoInterface(
      preparacao,
      {
        ambienteTesteAutorizado:
          AMBIENTE_TESTE && armazenamentoVerificado,
        cienciaResponsavel: ciencia,
        ocupado,
        confirmacaoAnterior: comprovante !== null,
        necessitaConciliacao,
        agora: Date.now(),
      }
    );

    if (!avaliacao.habilitada) {
      setErroConfirmacao(avaliacao.motivo);
      return;
    }

    const esperada = {
      tipo,
      preparacaoId: preparacao.preparacaoId,
      quantidade: preparacao.quantidade,
    };

    confirmacaoEmCurso.current = true;
    setConfirmando(true);
    setErroConfirmacao("");

    try {
      // Registrar a pendência antes de enviar a requisição.
      // Não armazenar XLSX, nomes, matrículas ou credenciais.

      if (localStorage.getItem(CHAVE_PENDENCIA) !== null) {

        const pendenciaExistente =
          interpretarPendenciaConfirmacao(
            JSON.parse(
              localStorage.getItem(CHAVE_PENDENCIA) ?? "null"
            )
          );

        setReferenciaPendente(
          pendenciaExistente?.preparacaoId ?? ""
        );

        setNecessitaConciliacao(true);
        confirmacaoEmCurso.current = false;
        return;
      }

      localStorage.setItem(
        CHAVE_PENDENCIA,
        JSON.stringify({
          preparacaoId: esperada.preparacaoId,
          tipo: esperada.tipo,
          quantidade: esperada.quantidade,
          iniciadoEm: Date.now(),
        })
      );

      setReferenciaPendente(esperada.preparacaoId);

    } catch {
      setNecessitaConciliacao(true);
      setErroConfirmacao(
        "Não foi possível registrar a tentativa com segurança. " +
        "Nenhuma solicitação de confirmação foi enviada."
      );

      confirmacaoEmCurso.current = false;
      return;
    } finally {
      // Liberar somente se a tentativa não pôde prosseguir.
      // A confirmação enviada mantém a trava até a resposta.
      if (!confirmacaoEmCurso.current) {
        setConfirmando(false);
      }
    }

    try {
      const parametros = new URLSearchParams({
        tipo,
        arquivo: arquivo.name,
        preparacaoId: esperada.preparacaoId,
      });

      const resposta = await fetch(
        `${base}/api/importacoes/notas/confirmar?${parametros}`,
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            "Content-Type": MIME,
          },
          body: arquivo,
          signal: AbortSignal.timeout(30000),
        }
      );

      const dados: unknown = await resposta.json();

      const interpretacao =
        interpretarConfirmacaoInterface(
          resposta.status,
          dados,
          esperada
        );

      // No piloto, uma rejeicao da tentativa nao comprova
      // necessariamente a inexistencia de uma confirmacao anterior.
      // Preservar o marcador ate a consulta conclusiva.

      if (
        AMBIENTE_PILOTO &&
        interpretacao.estado !== "confirmada"
      ) {
        setNecessitaConciliacao(true);
        setErroConfirmacao(interpretacao.mensagem);
        return;
      }

      if (interpretacao.estado === "indeterminada") {
        setNecessitaConciliacao(true);
        setErroConfirmacao(interpretacao.mensagem);
        return;
      }

      if (interpretacao.estado === "confirmada") {
        setComprovante(interpretacao.comprovante);
      } else {
        setErroConfirmacao(interpretacao.mensagem);
        setPreparacao(null);
      }

      // Somente retirar o marcador da própria tentativa
      // após uma resposta conclusiva.

      const marcador = JSON.parse(
        localStorage.getItem(CHAVE_PENDENCIA) ?? "null"
      );

      if (
        marcador?.preparacaoId !== esperada.preparacaoId ||
        marcador?.tipo !== esperada.tipo ||
        marcador?.quantidade !== esperada.quantidade
      ) {
        setNecessitaConciliacao(true);
        return;
      }

      localStorage.removeItem(CHAVE_PENDENCIA);
      setReferenciaPendente("");
      setNecessitaConciliacao(false);
      setCiencia(false);

    } catch {
      setNecessitaConciliacao(true);

      setErroConfirmacao(
        "Não foi possível determinar o resultado da importação. " +
        "Não reenvie a planilha antes da conciliação."
      );

    } finally {
      confirmacaoEmCurso.current = false;
      setConfirmando(false);
    }
  }

  async function consultarResultadoImportacao() {

    try {

      await executarComIsolamento(
        consultarResultadoImportacaoIsolada
      );

    } catch (falha) {

      setMensagemConciliacao(
        falha instanceof Error
          ? falha.message
          : "Não foi possível obter a trava segura."
      );
    }
  }

  async function consultarResultadoImportacaoIsolada(
    CHAVE_PENDENCIA: string
  ) {

    if (
      !CONFIRMACAO_PILOTO ||
      !necessitaConciliacao ||
      ocupado ||
      confirmacaoEmCurso.current ||
      conciliacaoEmCurso.current
    ) {
      return;
    }

    conciliacaoEmCurso.current = true;
    setConciliando(true);
    setMensagemConciliacao("");

    try {

      const original = localStorage.getItem(CHAVE_PENDENCIA);

      const pendencia = interpretarPendenciaConfirmacao(
        JSON.parse(original ?? "null")
      );

      if (!pendencia) {
        setMensagemConciliacao(
          "Referência de importação indisponível ou inválida. " +
          "Solicite a conferência da equipe responsável."
        );
        return;
      }

      const parametros = new URLSearchParams({
        preparacaoId: pendencia.preparacaoId,
      });

      const resposta = await fetch(
        `${base}/api/importacoes/notas/conciliar?${parametros}`,
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          signal: AbortSignal.timeout(30000),
        }
      );

      if (resposta.status === 401) {
        setMensagemConciliacao(
          "Sua sessão expirou. Entre novamente para consultar o resultado. " +
          "A referência foi preservada."
        );
        return;
      }

      const dados: unknown = await resposta.json();

      const interpretacao =
        interpretarConciliacaoInterface(
          resposta.status,
          dados,
          pendencia
        );

      if (interpretacao.estado !== "confirmada") {

        setMensagemConciliacao(
          interpretacao.mensagem
        );

        return;
      }

      // Conferir se outra aba modificou a pendencia.
      // Nunca apagar a referencia de uma tentativa diferente.

      if (
        localStorage.getItem(CHAVE_PENDENCIA) !== original
      ) {

        setMensagemConciliacao(
          "A referência foi modificada em outra aba. " +
          "Recarregue a página antes de continuar."
        );

        return;
      }

      localStorage.removeItem(CHAVE_PENDENCIA);

      setResultado(null);
      setPreparacao(null);
      setArquivo(null);
      setCiencia(false);
      setErro("");
      setErroPreparacao("");
      setErroConfirmacao("");

      setComprovante(interpretacao.comprovante);

      setReferenciaPendente("");
      setNecessitaConciliacao(false);
      setArmazenamentoVerificado(true);

      setMensagemConciliacao(
        "Resultado recuperado diretamente do servidor."
      );

      const campo = document.getElementById(
        "notas-arquivo"
      ) as HTMLInputElement | null;

      if (campo) campo.value = "";

    } catch {

      setMensagemConciliacao(
        "Não foi possível consultar o resultado. " +
        "A referência permanece preservada. " +
        "Não reenvie a planilha."
      );

    } finally {

      conciliacaoEmCurso.current = false;
      setConciliando(false);
    }
  }

  return (
    <main className="importacoes-fase5">
      <Cabecalho
        tag="AVALIAÇÕES / HOMOLOGAÇÃO 2027"
        titulo="Importações e modelos"
        descricao="Análise autenticada de Produtividade, Dirigibilidade, Jornada e Treinamentos."
      />

      <section className="painel">
        <BlocoTitulo
          superior="ARQUIVOS EXCEL"
          titulo="Modelos para preenchimento"
          descricao="Utilize os modelos padronizados."
        />

        <div className="lista-modelos">
          {modelos.map(modelo => (
            <article className="modelo" key={modelo.id}>
              <div>
                <h3>{modelo.titulo}</h3>
                <p>{modelo.subtitulo}</p>
              </div>

              <a
                className="botao botao-secundario"
                href={`${base}/modelos/${modelo.arquivo}`}
                download={modelo.arquivo}
              >
                Baixar XLSX
              </a>
            </article>
          ))}
        </div>
      </section>

      <section className="painel">
        <BlocoTitulo
          superior="VALIDAÇÃO DE PLANILHA"
          titulo="Prévia das avaliações"
          descricao="Nenhum registro será gravado nesta etapa."
        />

        <form onSubmit={analisar}>
          <div className="form-grid">
            <div className="campo">
              <label htmlFor="notas-tipo">Pilar</label>
              <select
                id="notas-tipo"
                value={tipo}
                disabled={ocupado || bloqueioImportacao}
                onChange={evento => {
                  limparEstadoConfirmacao();
                  setTipo(evento.target.value as Tipo);
                  setResultado(null);
                  setErro("");
                  setPreparacao(null);
                  setErroPreparacao("");
                }}
              >
                {TIPOS.map(valor => (
                  <option key={valor} value={valor}>
                    {valor.charAt(0).toUpperCase() + valor.slice(1)}
                  </option>
                ))}
              </select>
            </div>

            <div className="campo">
              <label htmlFor="notas-arquivo">Planilha XLSX</label>
              <input
                id="notas-arquivo"
                type="file"
                accept=".xlsx"
                disabled={ocupado || bloqueioImportacao}
                onChange={evento => {
                  limparEstadoConfirmacao();
                  setArquivo(evento.target.files?.[0] ?? null);
                  setResultado(null);
                  setErro("");
                  setPreparacao(null);
                  setErroPreparacao("");
                }}
              />
            </div>
          </div>

          <button
            type="submit"
            className="botao"
            disabled={
              !arquivo || ocupado || bloqueioImportacao
            }
          >
            {carregando ? "Analisando..." : "Analisar planilha"}
          </button>
        </form>

        {necessitaConciliacao && (
          <div className="bloco-info" role="alert">
            <h3>Confirmação pendente de conciliação</h3>

            <p>
              Não reenvie a planilha. Solicite a conferência
              do resultado ao administrador responsável.
            </p>

            {referenciaPendente && (
              <p>
                Referência da preparação:{" "}
                <code>{referenciaPendente}</code>
              </p>
            )}

            <p>
              Novas importações estão bloqueadas nesta tela.
            </p>

            {CONFIRMACAO_PILOTO && (
              <button
                type="button"
                className="botao"
                disabled={
                  ocupado ||
                  !referenciaPendente ||
                  !armazenamentoVerificado
                }
                onClick={consultarResultadoImportacao}
              >
                {conciliando
                  ? "Consultando resultado..."
                  : "Consultar resultado da importação"}
              </button>
            )}

            {mensagemConciliacao && (
              <p role="status">{mensagemConciliacao}</p>
            )}
          </div>
        )}

              {comprovante && (
                <div className="bloco-info" role="status">
                  <h3>Importação confirmada</h3>

                  <p>
                    <strong>Registros gravados:</strong>{" "}
                    {comprovante.inseridos}
                  </p>

                  <p>
                    <strong>Protocolo:</strong>{" "}
                    <code>{comprovante.importacaoId}</code>
                  </p>

                  <p>
                    Gravação confirmada pelo servidor.
                  </p>

                  <p>
                    <strong>Pilar:</strong>{" "}
                    {comprovante.tipo}
                  </p>

                  <p>
                    <strong>Preparação:</strong>{" "}
                    <code>{comprovante.preparacaoId}</code>
                  </p>

                  <p>
                    {AMBIENTE_PILOTO ? "Ambiente piloto de homologação." : "Ambiente descartável de testes."}
                  </p>
                </div>
              )}

        {!necessitaConciliacao &&
          mensagemConciliacao && (
            <p role="status">{mensagemConciliacao}</p>
          )}

        {erro && <p role="alert">{erro}</p>}

        {resultado && (
          <div role="status">
            <h3>Resultado da validação</h3>

            <p><strong>Registros:</strong> {resultado.total}</p>
            <p><strong>Válidos:</strong> {resultado.validos}</p>
            <p><strong>Com erro:</strong> {resultado.invalidos}</p>

            {resultado.erros.length > 0 && (
              <>
                <h3>Inconsistências</h3>
                <ul>
                  {resultado.erros.map((item, i) => (
                    <li key={`${item.linha}-${i}`}>
                      Linha {item.linha}: {item.problemas.join("; ")}
                    </li>
                  ))}
                </ul>
              </>
            )}

            {resultado.errosOmitidos > 0 && (
              <p>
                Mais {resultado.errosOmitidos} erros não exibidos.
              </p>
            )}

            <h3>Conciliação com o cadastro autorizado</h3>

            <p>
              <strong>Notas conciliadas:</strong>{" "}
              {resultado.conciliacao.conciliados}
            </p>
            <p>
              <strong>Bloqueadas pelo cadastro:</strong>{" "}
              {resultado.conciliacao.bloqueados}
            </p>

            {resultado.conciliacao.erros.length > 0 && (
              <ul>
                {resultado.conciliacao.erros.map((item, i) => (
                  <li key={`cadastro-${item.linha}-${i}`}>
                    Linha {item.linha}: {item.problemas.join("; ")}
                  </li>
                ))}
              </ul>
            )}

            {resultado.conciliacao.errosOmitidos > 0 && (
              <p>
                Mais {resultado.conciliacao.errosOmitidos}{" "}
                divergências não exibidas.
              </p>
            )}

            <h3>Notas existentes e ajustes</h3>
            <p>
              <strong>Novas potenciais:</strong>{" "}
              {resultado.comparacaoNotas.novasPotenciais}
            </p>
            <p>
              <strong>Notas inalteradas:</strong>{" "}
              {resultado.comparacaoNotas.inalteradas}
            </p>
            <p>
              <strong>Conflitos:</strong>{" "}
              {resultado.comparacaoNotas.conflitos}
            </p>
            <p>
              <strong>Protegidas por ajuste:</strong>{" "}
              {resultado.comparacaoNotas.protegidasPorAjuste}
            </p>

            {resultado.comparacaoNotas.erros.length > 0 && (
              <ul>
                {resultado.comparacaoNotas.erros.map((item, i) => (
                  <li key={`nota-${i}`}>
                    {item.competencia ?? "Competência não definida"}:
                    {" "}{item.problemas.join("; ")}
                  </li>
                ))}
              </ul>
            )}

            {resultado.comparacaoNotas.errosOmitidos > 0 && (
              <p>
                Mais {resultado.comparacaoNotas.errosOmitidos}{" "}
                conflitos não exibidos.
              </p>
            )}

            {!comprovante && !necessitaConciliacao && (
              <p>
                <strong>Importação não confirmada.</strong>{" "}
                A confirmação exige nova validação transacional.
              </p>
            )}


            <div className="bloco-info">
              <h3>Preparação da importação</h3>

              <p>
                {loteElegivel
                  ? "Todos os registros são candidatos a novas notas."
                  : "A preparação exige um lote integralmente válido, conciliado e composto por novas notas."}
              </p>

              <button
                type="button"
                className="botao"
                disabled={
                  !loteElegivel ||
                  !arquivo ||
                  ocupado ||
                  bloqueioImportacao ||
                  comprovante !== null ||
                  preparacao !== null
                }
                onClick={prepararImportacao}
              >
                {preparando
                  ? "Preparando..."
                  : "Preparar importação"}
              </button>

              {erroPreparacao && (
                <p role="alert">{erroPreparacao}</p>
              )}

              {erroConfirmacao && (
                <p role="alert">{erroConfirmacao}</p>
              )}

              {preparacao && (
                <div role="status">
                  <h3>Preparação validada</h3>

                  <p>
                    <strong>Registros preparados:</strong>{" "}
                    {preparacao.quantidade}
                  </p>

                  <p>
                    <strong>Integridade:</strong>{" "}
                    Verificada no servidor.
                  </p>

                  <p>
                    {preparacao.persistenciaConfirmada === true
                      ? "Preparação temporária registrada no ambiente de testes."
                      : "Preparação somente leitura, sem persistência."}
                  </p>

                  {preparacao.expiraEm !== undefined && (
                    <p>
                      <strong>Validade:</strong>{" "}
                      {new Date(
                        preparacao.expiraEm
                      ).toLocaleTimeString("pt-BR")}
                    </p>
                  )}

                  <p>
                    <strong>Arquivo:</strong>{" "}
                    {arquivo?.name}
                  </p>

                  <p>
                    <strong>Pilar:</strong>{" "}
                    {tipo}
                  </p>

                  {!comprovante &&
                    !confirmando &&
                    !necessitaConciliacao && (
                      <p>
                        Nenhuma nota foi gravada
                        nesta preparação.
                      </p>
                  )}

                  {segundosRestantes !== null &&
                    !comprovante && (
                      <p>
                        <strong>Tempo restante:</strong>{" "}
                        {Math.floor(segundosRestantes / 60)}m{" "}
                        {String(segundosRestantes % 60)
                          .padStart(2, "0")}s
                      </p>
                  )}

                  {AMBIENTE_TESTE &&
                    preparacao.persistenciaConfirmada === true &&
                    !comprovante &&
                    !necessitaConciliacao && (
                    <div>
                      <p>
                        {AMBIENTE_PILOTO
                          ? "Confirmação disponível no ambiente piloto de homologação."
                          : "Confirmação disponível exclusivamente no ambiente descartável de testes."}
                      </p>

                      <label>
                        <input
                          type="checkbox"
                          checked={ciencia}
                          disabled={
                            ocupado ||
                            bloqueioImportacao ||
                            segundosRestantes === 0
                          }
                          onChange={evento =>
                            setCiencia(evento.target.checked)
                          }
                        />
                        {" "}Revisei a planilha e estou ciente
                        da inclusão das novas notas.
                      </label>

                      <button
                        type="button"
                        className="botao"
                        disabled={
                          !estadoConfirmacao.habilitada ||
                          bloqueioImportacao
                        }
                        onClick={confirmarImportacao}
                      >
                        {confirmando
                          ? "Confirmando..."
                          : "Confirmar importação"}
                      </button>
                    </div>
                  )}

                  {!comprovante &&
                    !necessitaConciliacao &&
                    !estadoConfirmacao.habilitada && (
                      <p>{estadoConfirmacao.motivo}</p>
                  )}

                  <button
                    type="button"
                    className="botao botao-secundario"
                    disabled={
                      ocupado ||
                      bloqueioImportacao ||
                      comprovante !== null
                    }
                    onClick={() => {
                      limparEstadoConfirmacao();
                      setPreparacao(null);
                      setErroPreparacao("");
                    }}
                  >
                    Descartar preparação da tela
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      <section className="painel">
        <p>
          Segurança utiliza dois relatórios independentes:
          advertências e acidentes. A ausência de registros
          não autoriza nota 100 automaticamente.
        </p>
      </section>
    </main>
  );
}
