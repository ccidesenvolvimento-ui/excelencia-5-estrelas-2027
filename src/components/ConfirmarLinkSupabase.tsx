"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { clienteSupabaseBrowser, loginSupabaseHabilitado } from "@/lib/supabase/cliente-browser";
import styles from "@/app/entrada.module.css";
import { validarLinkAuth } from "@/lib/supabase/validar-link-auth";
import { confirmarTokenAuth } from "@/lib/supabase/confirmar-token-auth";

export function ConfirmarLinkSupabase() {
  const [mensagem, setMensagem] = useState("Verificando seu link de acesso...");

  const tentativaRef = useRef<Promise<{
    ok: boolean;
    mensagem?: string;
  }> | null>(null);

  useEffect(() => {
    let ativo = true;

    if (!tentativaRef.current) {
      tentativaRef.current = (async () => {
        const link = validarLinkAuth(window.location.href);

        // Remover dados sensíveis da URL antes de qualquer requisição.
        window.history.replaceState(
          null, "", window.location.pathname
        );

        if (!loginSupabaseHabilitado) {
          return {
            ok: false,
            mensagem: "Autenticação indisponível neste ambiente."
          };
        }

        if (!link.ok) {
          return {
            ok: false,
            mensagem: "Link inválido. Solicite um novo convite ou recuperação."
          };
        }

        const cliente = clienteSupabaseBrowser();
        if (!cliente) {
          return {
            ok: false,
            mensagem: "Autenticação indisponível neste ambiente."
          };
        }

        try {
          window.sessionStorage.removeItem(
            "excelencia:senha:fluxo-validado"
          );

          const resultado = await confirmarTokenAuth(cliente, link);

          if (!resultado.ok) {
            throw new Error("Confirmação não autorizada");
          }

          window.sessionStorage.setItem(
            "excelencia:senha:fluxo-validado",
            JSON.stringify({
              usuarioId: resultado.usuarioId,
              validadoEm: Date.now()
            })
          );

          return { ok: true };
        } catch {
          return {
            ok: false,
            mensagem: "Link inválido ou expirado. Solicite um novo link."
          };
        }
      })();
    }

    void tentativaRef.current.then(resultado => {
      if (!ativo) return;

      if (resultado.ok) {
        window.location.replace("/definir-senha");
      } else {
        setMensagem(resultado.mensagem ?? "Não foi possível validar o link.");
      }
    });

    return () => { ativo = false; };
  }, []);

  return <section className={styles.loginPanel}>
    <h1>Confirmação de acesso</h1>
    <p className={styles.loginNotice} role="status">{mensagem}</p>
    <Link href="/login">Voltar ao login</Link>
  </section>;
}
