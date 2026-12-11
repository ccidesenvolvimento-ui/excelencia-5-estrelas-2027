"use client";

import { consultarSessaoPiloto, bloquearConsultasSessaoPiloto, liberarConsultasSessaoPiloto } from "@/lib/sessao-piloto-cliente";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { IconeSistema, type NomeIconeSistema } from "@/components/IconesSistema";

type ItemMenu = { url: string; titulo: string; icone: NomeIconeSistema };
const itens: ItemMenu[] = [
  { url: "/visao-geral", titulo: "Visão geral", icone: "visao" },
  { url: "/ranking", titulo: "Ranking", icone: "ranking" },
  { url: "/pendencias", titulo: "Pendências", icone: "pendencias" },
  { url: "/importacoes", titulo: "Importações", icone: "importacoes" },
  { url: "/rh0034", titulo: "Cadastro RH0034", icone: "rh" },
  { url: "/ajustes-notas", titulo: "Ajustes de notas", icone: "ajustes-notas" },
  { url: "/configuracoes", titulo: "Configurações", icone: "configuracoes" },
  { url: "/diagnostico", titulo: "Testes e erros", icone: "diagnostico" },
  { url: "/motorista", titulo: "Portal do motorista", icone: "rh" },
];
const permissoesPiloto: Record<string, string> = {
  "/pendencias": "Pendências:Visualizar",
  "/ajustes-notas": "Ranking e relatórios:Editar",
  "/configuracoes": "Configurações:Visualizar",
  "/usuarios": "Configurações:Visualizar",
  "/diagnostico": "Configurações:Visualizar",
  "/motorista": "Configurações:Visualizar",

  ...(process.env.NEXT_PUBLIC_EXCELENCIA_RH0034_PILOTO_ENABLED === "true"
    ? { "/rh0034": "RH0034:Visualizar" }
    : {}),
  "/visao-geral": "Visão geral:Visualizar",
  "/ranking": "Ranking e relatórios:Visualizar",
  "/importacoes": "Importações:Visualizar",
};

type SessaoNavegacao = {
  caminho: string;
  nome: string;
  permissoes: string[];
  administrador: boolean;
};

const CHAVE_MENU = "excelencia-5-estrelas-sidebar-modo-v05";
type ModoMenu = "flutuante" | "fixo";

const EVENTO_MENU = "excelencia-5-estrelas-modo-menu";

function consultarModoMenu(): ModoMenu {
  try {
    return window.localStorage.getItem(CHAVE_MENU) === "fixo" ? "fixo" : "flutuante";
  } catch {
    return "flutuante";
  }
}

function consultarModoServidor(): ModoMenu {
  return "flutuante";
}

function observarModoMenu(atualizar: () => void): () => void {
  window.addEventListener("storage", atualizar);
  window.addEventListener(EVENTO_MENU, atualizar);
  return () => {
    window.removeEventListener("storage", atualizar);
    window.removeEventListener(EVENTO_MENU, atualizar);
  };
}

export function Navegacao({
  children,
  piloto = false,
}: {
  children: ReactNode;
  piloto?: boolean;
}) {
  const caminho = (usePathname() || "/").replace(/\/+$/, "") || "/";
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

  const paginaEntrada =
    caminho === "/" ||
    caminho === "/login" ||
    caminho === `${base}/login` ||
    Boolean(base && caminho === base) ||
    caminho === "/motorista" ||
    caminho.startsWith("/motorista/") ||
    Boolean(base && (
      caminho === `${base}/motorista` ||
      caminho.startsWith(`${base}/motorista/`)
    ));

  const [sessao, setSessao] =
    useState<SessaoNavegacao | null>(null);

  const [falhaSessao, setFalhaSessao] =
    useState("");

  const [saindo, setSaindo] =
    useState(false);

  const sessaoAtual =
    paginaEntrada ? null : sessao;

  const itensDisponiveis = piloto
    ? itens.filter(item =>
        sessaoAtual !== null &&
        Object.hasOwn(permissoesPiloto, item.url) &&
        (
          ![
            "/rh0034",
            "/pendencias",
            "/ajustes-notas",
            "/configuracoes",
            "/usuarios",
            "/diagnostico",
            "/motorista"
          ].includes(item.url) ||
          sessaoAtual.administrador === true
        ) &&
        sessaoAtual.permissoes.includes(
          permissoesPiloto[item.url]
        )
      )
    : itens;

  useEffect(() => {

    if (!piloto) return;

    if (paginaEntrada) {
      liberarConsultasSessaoPiloto();
      setSessao(null);
      setFalhaSessao("");
      return;
    }

    const controller = new AbortController();

    let ativo = true;

    const timer = window.setTimeout(
      () => controller.abort(),
      30000
    );

    setFalhaSessao("");

    void (async () => {

      try {

        const resposta = await consultarSessaoPiloto(controller.signal);

        if (!ativo) return;

        if (resposta.status === 401) {
          setSessao(null);
          window.location.replace(`${base}/login`);
          return;
        }

        if (!resposta.ok) {
          throw new Error("Sessao indisponivel");
        }

        const dados = await resposta.json();

        if (
          dados.autenticado !== true ||
          typeof dados.nome !== "string" ||
          !dados.nome.trim() ||
          !Array.isArray(dados.permissoes) ||
          dados.permissoes.some(
            (p: unknown) => typeof p !== "string"
          )
        ) {
          throw new Error("Sessao invalida");
        }

        if (ativo) {
          setSessao({
            caminho,
            nome: dados.nome,
            permissoes: dados.permissoes,
            administrador: dados.administrador === true,
          });
        }

      } catch {

        if (ativo) {
          setSessao(null);
          setFalhaSessao(
            "Não foi possível verificar sua sessão. Recarregue a página."
          );
        }

      } finally {
        window.clearTimeout(timer);
      }

    })();

    return () => {
      ativo = false;
      controller.abort();
      window.clearTimeout(timer);
    };

  }, [piloto, paginaEntrada, caminho, base]);

  async function encerrarSessao() {

    if (!piloto || saindo) return;

    bloquearConsultasSessaoPiloto();
    setSaindo(true);
    setFalhaSessao("");

    try {

      const resposta = await fetch(
        "/api/auth/piloto/logout",
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          signal: AbortSignal.timeout(30000),
        }
      );

      if (resposta.status === 401) {
        setSessao(null);
        window.location.replace(`${base}/login`);
        return;
      }

      const dados = await resposta.json();

      if (
        !resposta.ok ||
        dados.revogacaoConfirmada !== true
      ) {
        throw new Error("Revogacao nao confirmada");
      }

      setSessao(null);

      window.location.replace(`${base}/login`);

    } catch {

      setSessao(null);
      setFalhaSessao(
        "Não foi possível confirmar o encerramento da sessão. Tente sair novamente."
      );

    } finally {
      setSaindo(false);
    }
  }
  // No primeiro acesso a navegação começa flutuante. Só o botão superior fixa o menu.
  const modoPersistido = useSyncExternalStore(
    observarModoMenu,
    consultarModoMenu,
    consultarModoServidor
  );
  const [modoVolatil, setModoVolatil] = useState<ModoMenu | null>(null);
  const modoMenu = modoVolatil ?? modoPersistido;
  const [expansaoTemporaria, setExpansaoTemporaria] = useState(false);
  const [estadoMobile, setEstadoMobile] = useState({ caminho, aberto: false });
  const mobileAberto = estadoMobile.caminho === caminho && estadoMobile.aberto;

  function setMobileAberto(proximo: boolean | ((atual: boolean) => boolean)) {
    setEstadoMobile({
      caminho,
      aberto: typeof proximo === "function" ? proximo(mobileAberto) : proximo
    });
  }

  const flutuante = modoMenu === "flutuante";
  const expandida = !flutuante || expansaoTemporaria;

  useEffect(() => {
    if (!mobileAberto) return;
    const tecla = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") {
        setEstadoMobile(atual => ({ ...atual, aberto: false }));
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [mobileAberto]);

  function alternarModo() {
    const proximo: ModoMenu = flutuante ? "fixo" : "flutuante";
    setExpansaoTemporaria(false);
    try {
      window.localStorage.setItem(CHAVE_MENU, proximo);
      setModoVolatil(null);
      window.dispatchEvent(new Event(EVENTO_MENU));
    } catch {
      setModoVolatil(proximo);
    }
  }

  // A rota pública tem experiência independente e mobile-first, sem o painel administrativo.
  if(caminho === "/" || caminho === "/login" || caminho === `${base}/login` || (base && caminho === base) || caminho === "/motorista" || caminho.startsWith("/motorista/") || (base && (caminho===`${base}/motorista` || caminho.startsWith(`${base}/motorista/`)))) return <>{children}</>;

  return <div className={`app-shell ${flutuante ? "nav-recolhida" : "nav-fixa"} ${flutuante && expansaoTemporaria ? "nav-hover" : ""}`}>
    <aside
      className={`sidebar ${mobileAberto ? "sidebar-aberta" : ""}`}
      aria-label="Menu do sistema"
      onMouseEnter={() => { if (flutuante) setExpansaoTemporaria(true); }}
      onMouseLeave={() => setExpansaoTemporaria(false)}
      onFocusCapture={() => { if (flutuante) setExpansaoTemporaria(true); }}
      onBlurCapture={evento => {
        if (flutuante && !evento.currentTarget.contains(evento.relatedTarget as Node | null)) {
          setExpansaoTemporaria(false);
        }
      }}
    >
      <div className="branding">
        <div className="branding-top">
          <Link prefetch={piloto ? false : undefined} href={piloto ? (itensDisponiveis[0]?.url ?? "/login") : "/visao-geral"} className="branding-home" aria-label={piloto ? "Página inicial autorizada" : "Ir para Visão geral"} onClick={() => { setMobileAberto(false); if (flutuante) setExpansaoTemporaria(false); }}>
            <img className="branding-imagem" src={`${base}/marca-programa.png`} alt="Programa Excelência 5 Estrelas" />
            <span className="branding-marca-mini"><img className="estrela-oficial-mini" src={`${base}/estrela-oficial-5-estrelas.png`} alt="Símbolo oficial do Programa 5 Estrelas" /></span>
          </Link>
          <button
            type="button"
            className="sidebar-toggle"
            onClick={alternarModo}
            title={flutuante ? "Fixar menu aberto" : "Ativar menu flutuante"}
            aria-label={flutuante ? "Fixar menu lateral aberto" : "Ativar menu lateral flutuante"}
            aria-pressed={!flutuante}
          >
            <IconeSistema nome={flutuante ? "painel-abrir" : "painel-fechar"} tamanho={19}/>
          </button>
          <button type="button" className="mobile-close" aria-label="Fechar menu" onClick={() => setMobileAberto(false)}><IconeSistema nome="fechar" tamanho={19}/></button>
        </div>
        <span className="branding-subtitulo">Plataforma de avaliação · 2027</span>
      </div>
      <div className="ambiente" title={piloto ? "Ambiente piloto de homologação" : "Ambiente demonstrativo sem dados reais"}>
        <span className="ambiente-ponto" aria-hidden="true" />
        <span className="ambiente-texto">{piloto ? "AMBIENTE DE HOMOLOGAÇÃO" : "AMBIENTE DE DEMONSTRAÇÃO"}</span>
      </div>
      <nav id="menu-lateral" className="menu" aria-label="Páginas do sistema">
        {itensDisponiveis.map(item => <Link
          key={item.url}
          href={item.url}
          prefetch={piloto ? false : undefined}
          aria-label={item.titulo}
          aria-current={caminho === item.url ? "page" : undefined}
          className={[caminho === item.url ? "ativo" : "",item.url==="/ajustes-notas" ? "menu-ajustes-notas" : ""].filter(Boolean).join(" ")}
          title={!expandida && !mobileAberto ? item.titulo : undefined}
          onClick={() => {
            setMobileAberto(false);
            // Navegar NÃO altera o modo. Se flutuante, recolhe após a escolha.
            if (flutuante) setExpansaoTemporaria(false);
          }}
        >
          <span className="menu-icone"><IconeSistema nome={item.icone} tamanho={20}/></span>
          <span className="menu-rotulo">{item.titulo}{
      piloto && [
        "/pendencias",
        "/ajustes-notas",
        "/configuracoes",
        "/diagnostico",
        "/motorista"
      ].includes(item.url)
        ? " · Prévia"
        : ""
    }</span>
        </Link>)}
      </nav>
      <div className="sidebar-rodape">
        <span className="rodape-expandido">
          {piloto
            ? "Piloto operacional · Dados de homologação"
            : "Dados fictícios · Nenhuma informação corporativa"}
          <br/>
          {piloto ? "2027 · Acesso restrito" : "v0.8 · Protótipo visual"}
        </span>
        <span className="rodape-recolhido" aria-label={piloto ? "Piloto operacional" : "Protótipo versão 0.8"}>
          {piloto ? "2027" : "v0.8"}
        </span>
      </div>
    </aside>

    <div className="workspace">
      <header className="header">
        <button type="button" className="menu-toggle" onClick={() => setMobileAberto(v => !v)} aria-label={mobileAberto ? "Fechar menu" : "Abrir menu"} aria-expanded={mobileAberto} aria-controls="menu-lateral">
          <IconeSistema nome="menu" tamanho={22}/>
        </button>
        <div><strong>Excelência 5 Estrelas</strong><span>Programa de reconhecimento operacional</span></div>
        {piloto ? (
          <div className="sessao-piloto-cabecalho">
            <span className="chip-demo">PILOTO · 2027</span>

            {sessaoAtual && !saindo && (
              <span className="sessao-piloto-usuario">
                {sessaoAtual.nome}
              </span>
            )}

            <button
              type="button"
              className="botao"
              disabled={saindo}
              onClick={() => void encerrarSessao()}
            >
              {saindo ? "Encerrando..." : "Sair"}
            </button>
          </div>
        ) : (
          <span className="chip-demo">DEMO · 2027</span>
        )}
      </header>
      <div className="area-conteudo">
        {!piloto ? children : falhaSessao ? (
          <div className="bloco-info" role="alert">
            {falhaSessao}
          </div>
        ) : sessaoAtual && !saindo && sessaoAtual.caminho === caminho ? children : (
          <div className="bloco-info" role="status">
            Verificando sessão...
          </div>
        )}
      </div>
    </div>
    {mobileAberto && <button type="button" className="overlay" aria-label="Fechar menu lateral" onClick={() => setMobileAberto(false)} />}
  </div>;
}
