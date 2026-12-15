/**
 * Modelo do proxy de autenticação — usado SOMENTE no build Node do Next.js 16.
 *
 * Copiar para src/proxy.ts antes de 'next build' em modo Node.
 * NÃO instalar em builds com output: export (GitHub Pages).
 *
 * Cloudflare Access permanece obrigatório e Supabase Auth não substitui
 * autorização por filial (RLS), a ser implementada em outra etapa.
 */
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { permissaoParaRota } from "@/lib/permissoes-rotas";

import {
  COOKIE_AUTH_PILOTO,
  ambienteAuthPilotoSelecionado,
  obterContextoAuthPilotoServidor,
} from "@/lib/supabase/contexto-auth-piloto-servidor";

import {
  ambienteHttpAuthPilotoValido,
  respostaAuthPiloto,
} from "@/lib/supabase/http-auth-piloto-servidor";

const rotasPublicas = new Set([
  "/", "/login", "/recuperar-senha", "/definir-senha", "/auth/confirm",
]);
const recursosPublicos = new Set([
  "/favicon.ico", "/favicon.png", "/apple-touch-icon.png",
  "/robots.txt", "/sitemap.xml", "/manifest.webmanifest",
  "/marca-programa.png", "/estrela-oficial-5-estrelas.png",
]);

function publica(pathname: string) {
  const caminho = pathname.replace(/\/+$/, "") || "/";
  // Endpoints de API sempre passam pela verificação de identidade.
  if (caminho === "/api" || caminho.startsWith("/api/")) return false;
  return rotasPublicas.has(caminho) ||
    caminho === "/motorista" ||
    caminho.startsWith("/motorista/") ||
    caminho.startsWith("/_next/") ||
    recursosPublicos.has(caminho);
}

function naoAutorizado(request: NextRequest) {
  if (request.nextUrl.pathname === "/api" || request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ erro: "Autenticação necessária." }, { status: 401 });
  }
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

function requisicaoDePaginaHtml(request: NextRequest) {
  return request.headers.get("sec-fetch-dest") === "document" ||
    request.headers.get("accept")?.includes("text/html") === true;
}

function paginaAcessoNegado() {
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Acesso não autorizado | Excelência 5 Estrelas 2027</title>
  <style>
    :root { color-scheme: dark; font-family: "Segoe UI", Arial, sans-serif; }
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px; color: #eff7ff; background: radial-gradient(ellipse at 80% 0%, #133e60 0, transparent 51%), #071526; }
    main { width: min(100%, 590px); padding: clamp(28px, 6vw, 48px); border: 1px solid #78b8df59; border-radius: 22px; background: radial-gradient(ellipse at 100% 0, #20577855, transparent 60%), linear-gradient(140deg, #12273cf5, #0b1626f5); box-shadow: inset 0 1px #d5f0ff24, 0 26px 75px #01061170; }
    .marca { margin: 0 0 34px; color: #b5dff2; font-size: 12px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
    .codigo { display: inline-flex; align-items: center; gap: 9px; margin-bottom: 18px; color: #f4c77b; font-size: 11px; font-weight: 700; letter-spacing: .12em; }
    .codigo::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: #f4c77b; box-shadow: 0 0 0 4px #f4c77b1f; }
    h1 { margin: 0 0 18px; font-size: clamp(30px, 7vw, 44px); font-weight: 500; line-height: 1.1; letter-spacing: -.04em; }
    p { margin: 0; color: #b2c7d7; font-size: 16px; line-height: 1.7; }
    .acoes { margin-top: 34px; padding-top: 24px; border-top: 1px solid #9cbbd12e; }
    a { display: inline-flex; min-height: 48px; align-items: center; justify-content: center; padding: 0 20px; border: 1px solid #99ddff7a; border-radius: 9px; color: #dcf5ff; background: linear-gradient(110deg, #173f5b, #1d506d); font-size: 14px; font-weight: 600; text-decoration: none; }
    a:hover { border-color: #b7ebff; }
    a:focus-visible { outline: 2px solid #b1e9ff; outline-offset: 4px; }
  </style>
</head>
<body>
  <main aria-labelledby="titulo-acesso-negado">
    <p class="marca">Programa Excelência 5 Estrelas 2027</p>
    <span class="codigo">ACESSO NEGADO · 403</span>
    <h1 id="titulo-acesso-negado">Acesso não autorizado.</h1>
    <p>Sua conta não possui permissão para acessar esta área.</p>
    <div class="acoes"><a href="/login">Retornar à página de login</a></div>
  </main>
</body>
</html>`;
}

function acessoCorporativoNegado(request: NextRequest, mensagemJson: string) {
  const caminho = request.nextUrl.pathname;
  const rotaApi = caminho === "/api" || caminho.startsWith("/api/");

  if (!rotaApi && requisicaoDePaginaHtml(request)) {
    return new NextResponse(paginaAcessoNegado(), {
      status: 403,
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  return NextResponse.json(
    { erro: mensagemJson },
    { status: 403, headers: { "Cache-Control": "no-store" } }
  );
}

function configuracaoValida() {
  const url = process.env.SUPABASE_URL;
  const chave = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !chave?.startsWith("sb_publishable_")) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
    return { url: parsed.toString(), chave };
  } catch {
    return null;
  }
}

async function proxyPiloto(request: NextRequest) {

  const caminho = request.nextUrl.pathname;
  const metodo = request.method;

  // No piloto, nenhuma flag desabilitada pode
  // converter uma area protegida em demonstracao.

  if (!ambienteHttpAuthPilotoValido()) {
    return respostaAuthPiloto(
      { erro: "Ambiente piloto indisponivel." },
      403
    );
  }

  const caminhoNormalizado =
    caminho.replace(/[/]+$/, "") || "/";

  // Portal demonstrativo: acesso exclusivamente
  // de leitura e somente aos recursos conhecidos.
  const recursosPortalMotorista = new Set([
    "/motorista",
    "/motorista/sw.js",
    "/motorista/manifest.webmanifest",
    "/motorista/pwa-192.png",
    "/motorista/pwa-512.png",
    "/motorista/pwa-maskable-512.png",
  ]);

  if (
    caminhoNormalizado === "/motorista" ||
    caminhoNormalizado.startsWith("/motorista/")
  ) {
    if (
      recursosPortalMotorista.has(caminho) &&
      (metodo === "GET" || metodo === "HEAD")
    ) {
      const resposta = NextResponse.next({ request });

      resposta.headers.set(
        "Cache-Control",
        "private, no-store"
      );

      return resposta;
    }

    return acessoCorporativoNegado(
      request,
      "Recurso do portal não autorizado."
    );
  }

  // O diagnostico antigo permanece descontinuado.
  if (
    caminhoNormalizado === "/diagnostico" ||
    caminhoNormalizado.startsWith("/diagnostico/")
  ) {
    return acessoCorporativoNegado(
      request,
      "Área descontinuada no ambiente piloto."
    );
  }

  // Excecoes restritas aos handlers auditados.
  // Login e logout validam a origem no proprio handler.
  // Sessao verifica o token remotamente.

  const rotaAuthPermitida =
    (
      caminho === "/api/auth/piloto/login" &&
      metodo === "POST"
    ) ||
    (
      caminho === "/api/auth/piloto/logout" &&
      metodo === "POST"
    ) ||
    (
      caminho === "/api/auth/piloto/sessao" &&
      metodo === "GET"
    );

  if (rotaAuthPermitida) {
    return NextResponse.next({ request });
  }

  const rotaApi =
    caminho === "/api" ||
    caminho.startsWith("/api/");

  // Somente previa e preparacao foram integradas.
  // Confirmacao e demais APIs permanecem bloqueadas.

  const rotaNotasPermitida =
    process.env.EXCELENCIA_NOTAS_HTTP_PILOTO_ENABLED === "true" &&
    metodo === "POST" &&
    (
      caminho === "/api/importacoes/notas/previa" ||
      caminho === "/api/importacoes/notas/preparar"
    );

  const rotaConfirmacaoPermitida =
    process.env.EXCELENCIA_NOTAS_HTTP_PILOTO_ENABLED === "true" &&
    process.env.EXCELENCIA_NOTAS_HTTP_CONFIRMACAO_PILOTO_ENABLED === "true" &&
    process.env.EXCELENCIA_IMPORTACOES_NOTAS_CONFIRMACAO_ENABLED === "true" &&
    metodo === "POST" &&
    (
      caminho === "/api/importacoes/notas/confirmar" ||
      caminho === "/api/importacoes/notas/conciliar"
    );

  // Seguranca operacional: somente rotas e metodos
  // explicitamente autorizados no ambiente piloto.
  // Cada handler revalida sessao, perfil, filial e fonte.

  const rotaSegurancaPermitida =
    process.env.EXCELENCIA_SEGURANCA_PILOTO_ENABLED === "true" &&
    process.env.EXCELENCIA_SEGURANCA_GATEWAY_ENABLED === "true" &&
    process.env.EXCELENCIA_SEGURANCA_HTTP_ENABLED === "true" &&
    (
      (
        caminho === "/api/importacoes/seguranca/contexto" &&
        metodo === "GET"
      ) ||
      (
        metodo === "POST" &&
        (
          caminho === "/api/importacoes/seguranca/preparar" ||
          caminho === "/api/importacoes/seguranca/conciliar" ||
          (
            caminho === "/api/importacoes/seguranca/confirmar" &&
            process.env.EXCELENCIA_SEGURANCA_CONFIRMACAO_ENABLED === "true"
          )
        )
      )
    );

  const rotaRankingPermitida =
    process.env.EXCELENCIA_RANKING_PREVIA_ENABLED === "true" &&
    process.env.EXCELENCIA_RANKING_PG_PILOTO_ENABLED === "true" &&
    caminho === "/api/ranking-efetivo" &&
    metodo === "GET";

  const rotaPreviaRh0034Permitida =
    process.env.EXCELENCIA_RH0034_HTTP_PILOTO_ENABLED === "true" &&
    caminho === "/api/rh0034/previa" &&
    metodo === "POST";

  const rotaOperacionalRh0034Permitida =
    process.env.EXCELENCIA_RH0034_HTTP_PILOTO_ENABLED === "true" &&
    process.env.EXCELENCIA_RH0034_OPERACIONAL_HTTP_ENABLED === "true" &&
    metodo === "POST" &&
    (
      caminho === "/api/rh0034/preparar" ||
      caminho === "/api/rh0034/conciliar" ||
      (
        caminho === "/api/rh0034/confirmar" &&
        process.env.EXCELENCIA_RH0034_GRAVACAO_HTTP_PILOTO_ENABLED === "true" &&
        process.env.EXCELENCIA_RH0034_PERSISTENCIA_LAB === "true"
      )
    );

  // Revisao inicial de classificacao: somente leitura.
  // O handler valida origem, sessao, permissao e filial.
  const rotaClassificacaoRh0034Permitida =
    process.env.EXCELENCIA_RH0034_HTTP_PILOTO_ENABLED === "true" &&
    process.env.EXCELENCIA_RH0034_CLASSIFICACAO_PREVIA_ENABLED === "true" &&
    process.env.EXCELENCIA_RH0034_CONFIRMACAO_ENABLED === "false" &&
    caminho === "/api/rh0034/classificar" &&
    metodo === "POST";

  const rotaPersistenciaClassificacaoPermitida =
    process.env.EXCELENCIA_RH0034_CLASSIFICACAO_VINCULO_LAB === "true" &&
    process.env.EXCELENCIA_RH0034_HTTP_PILOTO_ENABLED === "true" &&
    process.env.EXCELENCIA_RH0034_CLASSIFICACAO_PREVIA_ENABLED === "true" &&
    process.env.EXCELENCIA_RH0034_CLASSIFICACAO_PERSISTENCIA_LAB === "true" &&
    process.env.EXCELENCIA_RH0034_CLASSIFICACAO_GRAVACAO_HTTP_ENABLED === "true" &&
    process.env.EXCELENCIA_RH0034_CONFIRMACAO_ENABLED === "false" &&
    metodo === "POST" &&
    (
      caminho === "/api/rh0034/classificar/confirmar" ||
      caminho === "/api/rh0034/classificar/conciliar" ||
      (
        caminho === "/api/rh0034/classificar/encerrar" &&
        process.env.EXCELENCIA_RH0034_CLASSIFICACAO_ENCERRAMENTO_LAB === "true"
      )
    );

  const rotaColaboradoresRh0034Permitida =
    process.env.EXCELENCIA_RH0034_HTTP_PILOTO_ENABLED === "true" &&
    caminho === "/api/corporativo/colaboradores" &&
    metodo === "GET";

  // Gestao administrativa: encaminhar somente os metodos
  // auditados. O handler revalida sessao, perfil, filial,
  // permissoes, origem nas escritas e flags de criacao.
  const rotaUsuariosPermitida =
    process.env.EXCELENCIA_USUARIOS_HTTP_ENABLED === "true" &&
    process.env.EXCELENCIA_USUARIOS_PG_ENABLED === "true" &&
    caminho === "/api/administracao/usuarios" &&
    (
      metodo === "GET" ||
      metodo === "POST" ||
      (
        metodo === "PATCH" &&
        process.env.EXCELENCIA_USUARIOS_EDICAO_ENABLED === "true"
      )
    );

  if (
    rotaUsuariosPermitida ||
    rotaOperacionalRh0034Permitida ||
    rotaClassificacaoRh0034Permitida ||
    rotaPersistenciaClassificacaoPermitida ||
    rotaColaboradoresRh0034Permitida ||
    rotaNotasPermitida ||
    rotaSegurancaPermitida ||
    rotaConfirmacaoPermitida ||
    rotaRankingPermitida ||
    rotaPreviaRh0034Permitida
  ) {
    return NextResponse.next({ request });
  }

  if (rotaApi) {
    return respostaAuthPiloto(
      { erro: "Endpoint ainda nao autorizado no piloto." },
      403
    );
  }

  // Recuperacao de senha e portal do motorista
  // ainda nao foram integrados neste ambiente.
  const paginaPublica =
    caminho === "/" ||
    caminho === "/login" ||
    caminho.startsWith("/_next/") ||
    recursosPublicos.has(caminho);

  if (paginaPublica) {
    return NextResponse.next({ request });
  }

  try {

    const contexto = await obterContextoAuthPilotoServidor(
      request.cookies.get(COOKIE_AUTH_PILOTO)?.value
    );

    if (!contexto) {
      return naoAutorizado(request);
    }

    // Downloads restritos aos modelos cadastrados.
    const modelosAutorizados = new Set([
      "/modelos/Modelo_Dirigibilidade_2027.xlsx",
      "/modelos/Modelo_Jornada_2027.xlsx",
      "/modelos/Modelo_Produtividade_2027.xlsx",
      "/modelos/Modelo_Seguranca_Acidentes_2027.xlsx",
      "/modelos/Modelo_Seguranca_Advertencias_2027.xlsx",
      "/modelos/Modelo_Treinamentos_2027.xlsx",
    ]);

    if (caminho.startsWith("/modelos/")) {

      if (
        !modelosAutorizados.has(caminho) ||
        (metodo !== "GET" && metodo !== "HEAD") ||
        process.env.EXCELENCIA_NOTAS_HTTP_PILOTO_ENABLED !== "true" ||
        process.env.NEXT_PUBLIC_IMPORTACOES_NOTAS_PREVIA_ENABLED !== "true" ||
        contexto.filiais.length === 0 ||
        !contexto.permissoes.includes("Importações:Visualizar")
      ) {
        return respostaAuthPiloto(
          { erro: "Download nao autorizado." },
          403
        );
      }

      const respostaModelo = NextResponse.next({
        request
      });

      respostaModelo.headers.set(
        "Cache-Control",
        "no-store, private"
      );

      respostaModelo.headers.set(
        "X-Content-Type-Options",
        "nosniff"
      );

      respostaModelo.headers.set(
        "Content-Disposition",
        'attachment; filename="' +
          caminho.split("/").pop() +
          '"'
      );

      return respostaModelo;
    }

    // No piloto, somente paginas efetivamente integradas.
    // Uma flag ausente nunca deve habilitar dados demo.

    const paginasOperacionais: Record<string, boolean> = {

      "/pendencias":
        contexto.administrador === true,

      "/ajustes-notas":
        contexto.administrador === true,

      "/configuracoes":
        contexto.administrador === true,

      "/usuarios":
        contexto.administrador === true,

      "/relatorios":
        process.env.EXCELENCIA_RANKING_PREVIA_ENABLED === "true" &&
        process.env.EXCELENCIA_RANKING_PG_PILOTO_ENABLED === "true",


      "/rh0034":
        process.env.EXCELENCIA_RH0034_HTTP_PILOTO_ENABLED === "true" &&
        contexto.administrador === true,

      "/ranking":
        process.env.EXCELENCIA_RANKING_PREVIA_ENABLED === "true" &&
        process.env.EXCELENCIA_RANKING_PG_PILOTO_ENABLED === "true" &&
        process.env.NEXT_PUBLIC_EXCELENCIA_RANKING_EFETIVO_ENABLED === "true",

      "/visao-geral":
        process.env.EXCELENCIA_RANKING_PREVIA_ENABLED === "true" &&
        process.env.EXCELENCIA_RANKING_PG_PILOTO_ENABLED === "true" &&
        process.env.EXCELENCIA_INDICADORES_ENABLED === "true" &&
        process.env.NEXT_PUBLIC_EXCELENCIA_INDICADORES_ENABLED === "true",

      "/importacoes":
        process.env.EXCELENCIA_NOTAS_HTTP_PILOTO_ENABLED === "true" &&
        process.env.NEXT_PUBLIC_IMPORTACOES_NOTAS_PREVIA_ENABLED === "true",
    };

    if (
      !Object.hasOwn(paginasOperacionais, caminho) ||
      paginasOperacionais[caminho] !== true
    ) {
      return acessoCorporativoNegado(
        request,
        "Área ainda não disponível no ambiente piloto."
      );
    }

    const permissao = permissaoParaRota(caminho);

    if (
      !permissao ||
      contexto.filiais.length === 0 ||
      !contexto.permissoes.includes(permissao)
    ) {
      return acessoCorporativoNegado(
        request,
        "Acesso corporativo nao autorizado."
      );
    }

    const resposta = NextResponse.next({ request });

    resposta.headers.set(
      "Cache-Control", "no-store, private"
    );

    return resposta;

  } catch {
    return respostaAuthPiloto(
      { erro: "Autenticacao temporariamente indisponivel." },
      503
    );
  }
}

export async function proxy(request: NextRequest) {

  // Uma compilacao destinada ao piloto deve permanecer
  // no fluxo protegido mesmo com configuracao invalida.
  // proxyPiloto valida o ambiente antes de liberar rotas.
  const compilacaoPiloto =
    process.env.NEXT_PUBLIC_EXCELENCIA_LOGIN_PILOTO_ENABLED === "true";

  if (
    compilacaoPiloto ||
    ambienteAuthPilotoSelecionado()
  ) {
    return proxyPiloto(request);
  }

  // A versão demonstrativa continua funcionando até a ativação autorizada.
  if (process.env.EXCELENCIA_AUTH_GUARD_ENABLED !== "true") {
    return NextResponse.next({ request });
  }
  if (publica(request.nextUrl.pathname)) {
    return NextResponse.next({ request });
  }

  const config = configuracaoValida();
  // Fail closed: flag ligada sem configuração NÃO deixa abrir área restrita.
  if (!config) return naoAutorizado(request);

  let resposta = NextResponse.next({ request });

  // Preserva cookies gerados pelo Supabase em respostas de erro.
  // Em 401, encaminha SOMENTE instrucoes de remocao.
  function finalizarComCookies(
    destino: NextResponse,
    somenteRemocao = false
  ) {
    for (const cookie of resposta.cookies.getAll()) {
      const expiracao = cookie.expires
        ? new Date(cookie.expires).getTime()
        : Number.NaN;
      const remocao =
        cookie.value === "" &&
        (cookie.maxAge === 0 ||
          (Number.isFinite(expiracao) && expiracao <= Date.now()));

      if (!somenteRemocao || remocao) {
        destino.cookies.set(cookie);
      }
    }
    return destino;
  }

  const supabase = createServerClient(config.url, config.chave, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesParaDefinir) {
        // Propaga tokens renovados tanto no request atual quanto no browser.
        cookiesParaDefinir.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );

        // Preservar cookies de chamadas anteriores de setAll.
        const cookiesAnteriores = resposta.cookies.getAll();
        resposta = NextResponse.next({ request });

        cookiesAnteriores.forEach((cookie) => {
          resposta.cookies.set(cookie);
        });

        cookiesParaDefinir.forEach(({ name, value, options }) => {
          resposta.cookies.set(name, value, options);
        });
      },
    },
  });

  try {
    // getUser consulta Auth remotamente; não confia em sessão local não verificada.
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      return finalizarComCookies(naoAutorizado(request), true);
    }

    // Somente rotas e metodos explicitamente auditados
    // podem chegar aos seus handlers, que validam operacao e filial.
    const caminhoApi = request.nextUrl.pathname;
    if (caminhoApi === "/api" || caminhoApi.startsWith("/api/")) {
      const leituraColaboradores =
        caminhoApi === "/api/corporativo/colaboradores" &&
        request.method === "GET";

      const previaRh0034 =
        caminhoApi === "/api/rh0034/previa" &&
        request.method === "POST";

      const confirmarRh0034 =
        caminhoApi === "/api/rh0034/confirmar" &&
        request.method === "POST";

      const previaNotas =
        caminhoApi === "/api/importacoes/notas/previa" &&
        request.method === "POST";

      const previaRanking =
        caminhoApi === "/api/ranking-efetivo" &&
        request.method === "GET";

      if (
        !leituraColaboradores &&
        !previaRh0034 &&
        !confirmarRh0034 &&
        !previaNotas &&
        !previaRanking
      ) {
        return finalizarComCookies(
          acessoCorporativoNegado(
            request,
            "Endpoint ainda nao autorizado no piloto."
          )
        );
      }

      // O handler ainda deve validar perfil, permissao e RLS.
      return resposta;
    }

    // Permissões corporativas são consultadas no Supabase.
    // Uma sessão válida, sozinha, não concede acesso às páginas.
    const permissaoExigida = permissaoParaRota(
      request.nextUrl.pathname
    );

    // Rotas corporativas não cadastradas são negadas por padrão.
    // APIs e Portal do Motorista preservam seu tratamento atual.
    const caminho = request.nextUrl.pathname;
    const rotaApi =
      caminho === "/api" || caminho.startsWith("/api/");
    const rotaMotorista =
      caminho === "/motorista" || caminho.startsWith("/motorista/");

    if (!permissaoExigida && !rotaApi && !rotaMotorista) {
      return finalizarComCookies(
        acessoCorporativoNegado(
          request,
          "Rota corporativa não autorizada."
        )
      );
    }

    if (permissaoExigida) {
      const negarAcesso = () =>
        finalizarComCookies(
          acessoCorporativoNegado(
            request,
            "Acesso corporativo não autorizado."
          )
        );

      const { data: perfil, error: erroPerfil } =
        await supabase
          .from("perfis")
          .select("usuario_id")
          .eq("usuario_id", data.user.id)
          .eq("ativo", true)
          .maybeSingle();

      if (erroPerfil || !perfil) return negarAcesso();

      const [resultadoFiliais, resultadoPermissoes] =
        await Promise.all([
          supabase
            .from("filiais_usuario")
            .select("filial_id")
            .eq("usuario_id", data.user.id)
            .limit(1),

          supabase
            .from("permissoes_usuario")
            .select("permissao")
            .eq("usuario_id", data.user.id)
            .eq("permissao", permissaoExigida)
            .limit(1),
        ]);

      if (
        resultadoFiliais.error ||
        !resultadoFiliais.data?.length ||
        resultadoPermissoes.error ||
        !resultadoPermissoes.data?.length
      ) {
        return negarAcesso();
      }
    }

    return resposta;
  } catch {
    return finalizarComCookies(naoAutorizado(request), true);
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
