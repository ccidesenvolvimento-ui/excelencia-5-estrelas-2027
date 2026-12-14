"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { SetaEntrada } from "@/components/EntradaInstitucional";
import styles from "@/app/entrada.module.css";

const piloto =
  process.env.NEXT_PUBLIC_EXCELENCIA_LOGIN_PILOTO_ENABLED === "true";

const habilitadoSupabase =
  process.env.NEXT_PUBLIC_SUPABASE_LOGIN_ENABLED === "true" &&
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_publishable_"));

const habilitado = piloto || habilitadoSupabase;

function clienteNavegador() {
  if (piloto) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!habilitado || !url || !chave) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
  } catch {
    return null;
  }
  return createBrowserClient(url, chave);
}

/**
 * Somente prova de autenticação com Supabase Auth.
 * Um usuário logado NÃO recebe autorização para dados corporativos.
 * O painel segue demonstrativo até termos guards SSR + RLS por filial.
 */
export function FormularioLoginSupabase() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [usuario, setUsuario] = useState<string | null>(null);

  const [permissoes, setPermissoes] = useState<string[]>([]);
  const [verificando, setVerificando] = useState(piloto);

  const destinos = [
    ["Visão geral:Visualizar", "/visao-geral", "Acessar visão geral"],
    ["Ranking e relatórios:Visualizar", "/ranking", "Acessar ranking"],
    ["Importações:Visualizar", "/importacoes", "Acessar importações"],
    ...(process.env.NEXT_PUBLIC_EXCELENCIA_RH0034_PILOTO_ENABLED === "true"
      ? [["RH0034:Visualizar", "/rh0034", "Acessar colaboradores"]]
      : []),
  ];

  const destino = destinos.find(
    ([permissao]) => permissoes.includes(permissao)
  );

  const rotaAutorizada = destino?.[1];

  // Manter o formulario durante a transicao.
  const redirecionando = Boolean(
    piloto && usuario && rotaAutorizada
  );

  const entradaBloqueada =
    ocupado || redirecionando;

  // Redirecionar somente apos a confirmacao da identidade
  // e das permissoes retornadas pelo servidor.
  useEffect(() => {
    if (
      !piloto ||
      verificando ||
      ocupado ||
      !usuario ||
      !rotaAutorizada
    ) {
      return;
    }

    window.location.replace(rotaAutorizada);
  }, [
    verificando,
    ocupado,
    usuario,
    rotaAutorizada,
  ]);

  useEffect(() => {

    if (piloto) {

      const controller = new AbortController();

      void (async () => {

        try {

          const resposta = await fetch(
            "/api/auth/piloto/sessao",
            {
              credentials: "same-origin",
              cache: "no-store",
              signal: controller.signal,
            }
          );

          if (resposta.status === 401) {
            setUsuario(null);
            setPermissoes([]);
            return;
          }

          if (!resposta.ok) {
            throw new Error("Sessao indisponivel.");
          }

          const dados = await resposta.json();

          if (
            dados.autenticado !== true ||
            typeof dados.nome !== "string" ||
            !Array.isArray(dados.permissoes) ||
            dados.permissoes.some(
              (p: unknown) => typeof p !== "string"
            )
          ) {
            throw new Error("Sessao invalida.");
          }

          if (!controller.signal.aborted) {
            setUsuario(dados.nome);
            setPermissoes(dados.permissoes);
          }

        } catch {

          if (!controller.signal.aborted) {
            setMensagem(
              "Não foi possível consultar a sessão."
            );
          }

        } finally {

          if (!controller.signal.aborted) {
            setVerificando(false);
          }
        }
      })();

      return () => controller.abort();
    }

    if (!habilitado) return;
    const cliente = clienteNavegador();
    if (!cliente) return;
    let ativo = true;
    void cliente.auth.getUser().then(({ data, error }) => {
      if (ativo && !error) setUsuario(data.user?.email ?? null);
    });
    const { data: listener } = cliente.auth.onAuthStateChange((_evento, sessao) => {
      if (ativo && !sessao) setUsuario(null);
      // Tokens em cookies não concedem autorização: identidade validada no servidor futuramente.
    });
    return () => {
      ativo = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (
      !habilitado ||
      entradaBloqueada ||
      verificando
    ) return;

    if (piloto) {

      setOcupado(true);
      setMensagem("");

      try {

        const resposta = await fetch(
          "/api/auth/piloto/login",
          {
            method: "POST",
            credentials: "same-origin",
            cache: "no-store",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              email: email.trim(),
              senha,
            }),
            signal: AbortSignal.timeout(60000),
          }
        );

        if (!resposta.ok) {

          setMensagem(
            resposta.status === 401
              ? "Não foi possível entrar. Confira suas credenciais."
              : "Acesso indisponível. Procure a equipe responsável."
          );

          return;
        }

        const login = await resposta.json();

        if (login.autenticado !== true) {
          throw new Error("Login invalido.");
        }

        const consulta = await fetch(
          "/api/auth/piloto/sessao",
          {
            credentials: "same-origin",
            cache: "no-store",
            signal: AbortSignal.timeout(30000),
          }
        );

        if (!consulta.ok) {
          throw new Error("Sessao nao confirmada.");
        }

        const contexto = await consulta.json();

        if (
          contexto.autenticado !== true ||
          typeof contexto.nome !== "string" ||
          !Array.isArray(contexto.permissoes) ||
          contexto.permissoes.some(
            (p: unknown) => typeof p !== "string"
          )
        ) {
          throw new Error("Contexto invalido.");
        }

        setUsuario(contexto.nome);
        setPermissoes(contexto.permissoes);
        setMensagem("Sessão autenticada com sucesso.");

      } catch {

        setMensagem(
          "Não foi possível confirmar sua sessão. Recarregue a página."
        );

      } finally {

        setSenha("");
        setOcupado(false);
      }

      return;
    }

    const cliente = clienteNavegador();
    if (!cliente) {
      setMensagem("Autenticação indisponível. Procure a equipe de desenvolvimento.");
      return;
    }
    setOcupado(true);
    setMensagem("");
    try {
      const { error } = await cliente.auth.signInWithPassword({
        email: email.trim(),
        password: senha,
      });
      setSenha("");
      if (error) {
        setMensagem("Não foi possível entrar. Confira as credenciais ou procure a equipe.");
        return;
      }
      const confirmado = await cliente.auth.getUser();
      if (confirmado.error || !confirmado.data.user) {
        await cliente.auth.signOut();
        setMensagem("Não foi possível validar sua sessão. Tente novamente.");
        return;
      }
      setUsuario(confirmado.data.user.email ?? "Usuário autenticado");
      setMensagem("Identidade verificada no Supabase. As áreas corporativas ainda estão em desenvolvimento.");
    } catch {
      setMensagem("Falha temporária ao conectar ao serviço de autenticação.");
    } finally {
      setOcupado(false);
    }
  }

  async function sair() {

    if (piloto) {

      if (ocupado) return;

      setOcupado(true);
      setMensagem("");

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

        if (resposta.status !== 200 &&
            resposta.status !== 503) {
          throw new Error("Logout indisponivel.");
        }

        setUsuario(null);
        setPermissoes([]);
        setEmail("");
        setSenha("");

        const dados = await resposta.json();

        setMensagem(
          resposta.ok && dados.revogacaoConfirmada === true
            ? "Sessão encerrada."
            : "Revogação remota não confirmada. Procure a equipe responsável."
        );

      } catch {

        setMensagem(
          "Não foi possível confirmar a saída. Tente novamente."
        );

      } finally {

        setOcupado(false);
      }

      return;
    }

    const cliente = clienteNavegador();
    if (!cliente || ocupado) return;
    setOcupado(true);
    try {
      const { error } = await cliente.auth.signOut();
      if (error) {
        setMensagem("Não foi possível encerrar sua sessão. Tente novamente.");
        return;
      }
      setUsuario(null);
      setEmail("");
      setSenha("");
      setMensagem("Sessão encerrada.");
    } finally {
      setOcupado(false);
    }
  }

  if (piloto && verificando) {
    return <p className={styles.loginNotice} role="status">
      Verificando sessão...
    </p>;
  }

  if (!habilitado) {
    return <>
      <div className={styles.availability} id="estado-acesso"><span className={styles.statusDot}/><span>Integração corporativa em preparação</span></div>
      <div className={styles.fields} aria-describedby="estado-acesso aviso-login">
        <label htmlFor="email-corporativo">E-mail corporativo</label>
        <input id="email-corporativo" type="email" placeholder="seu.nome@empresa.com.br" disabled autoComplete="off" />
        <label htmlFor="senha-corporativa">Senha</label>
        <input id="senha-corporativa" type="password" placeholder="Sua senha corporativa" disabled autoComplete="off" />
        <button type="button" disabled className={styles.loginButton}>Acesso ainda indisponível <SetaEntrada /></button>
      </div>
      <p id="aviso-login" className={styles.loginNotice}>O login será habilitado após a integração segura com o serviço de autenticação corporativa. Nenhuma credencial é coletada nesta versão.</p>
    </>;
  }

  if (usuario && !redirecionando) {
    return <>
      <div className={styles.availability}><span className={styles.statusDot}/><span>Identidade autenticada</span></div>
      <p className={styles.loginNotice}>
        {piloto
          ? `Bem-vindo(a), ${usuario}.`
          : `Sessão de teste: ${usuario}. Nenhum acesso a avaliações ou colaboradores foi liberado.`}
      </p>

      {piloto && (
        <p className={styles.loginNotice}>
          Sua sessão está autenticada, mas ainda não há áreas liberadas para sua conta.
        </p>
      )}
      <button type="button" className={styles.loginButton} disabled={ocupado} onClick={() => void sair()}>
        {ocupado ? "Encerrando sessão..." : "Sair da sessão"} <SetaEntrada />
      </button>
      <p className={styles.loginNotice} role="status" aria-live="polite">{mensagem}</p>
    </>;
  }

  return <>
    <div className={styles.availability} id="estado-acesso"><span className={styles.statusDot}/><span>{piloto ? "Autenticação segura — Piloto" : "Autenticação Supabase — Testes"}</span></div>
    <form className={styles.fields} onSubmit={enviar} aria-describedby="estado-acesso aviso-login">
      <label htmlFor="email-corporativo">E-mail corporativo</label>
      <input id="email-corporativo" type="email" placeholder="seu.nome@empresa.com.br" autoComplete="username" required maxLength={254} value={email}
          disabled={entradaBloqueada}
          onChange={e => setEmail(e.target.value)} />
      <label htmlFor="senha-corporativa">Senha</label>
      <input id="senha-corporativa" type="password" placeholder="Sua senha corporativa" autoComplete="current-password" required maxLength={1024} value={senha}
          disabled={entradaBloqueada}
          onChange={e => setSenha(e.target.value)} />
      <button
        type="submit"
        disabled={entradaBloqueada}
        aria-busy={entradaBloqueada}
        className={styles.loginButton}
      >
        {redirecionando
          ? "Entrando..."
          : ocupado
            ? "Validando..."
            : piloto
              ? "Entrar"
              : "Entrar (teste)"}
        <SetaEntrada />
      </button>
    </form>
    <p id="aviso-login" className={styles.loginNotice}>
      {piloto
        ? "Ambiente de homologação. Acesso restrito às contas autorizadas pela equipe."
        : "Acesso temporário para contas previamente criadas pela equipe. Ainda não é possível consultar dados reais."}
    </p>
    <p
      className={styles.loginNotice}
      role="status"
      aria-live="polite"
    >
      {redirecionando
        ? "Aguarde, estamos acessando sua área."
        : mensagem}
    </p>
  </>;
}
