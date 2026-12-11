"use client";

type Consulta = {
  promessa: Promise<Response>;
  controlador: AbortController;
};

let atual: Consulta | null = null;
let encerrando = false;

export function invalidarConsultaSessaoPiloto() {
  const anterior = atual;
  atual = null;
  anterior?.controlador.abort();
}

export function bloquearConsultasSessaoPiloto() {
  encerrando = true;
  invalidarConsultaSessaoPiloto();
}

export function liberarConsultasSessaoPiloto() {
  invalidarConsultaSessaoPiloto();
  encerrando = false;
}

export async function consultarSessaoPiloto(
  signal?: AbortSignal
): Promise<Response> {

  signal?.throwIfAborted();

  if (encerrando) {
    throw new Error("Sessao em encerramento.");
  }

  if (!atual) {

    const controlador = new AbortController();

    const timer = setTimeout(
      () => controlador.abort(),
      30000
    );

    const promessa = (async () => {

      const resposta = await fetch(
        "/api/auth/piloto/sessao",
        {
          credentials: "same-origin",
          cache: "no-store",
          signal: controlador.signal,
        }
      );

      const corpo = await resposta.arrayBuffer();

      controlador.signal.throwIfAborted();

      return new Response(corpo, {
        status: resposta.status,
        statusText: resposta.statusText,
        headers: resposta.headers,
      });

    })();

    const consulta = {
      promessa,
      controlador,
    };

    atual = consulta;

    const limpar = () => {

      clearTimeout(timer);

      if (atual === consulta) {
        atual = null;
      }

    };

    void promessa.then(limpar, limpar);

  }

  const consulta = atual;

  return new Promise<Response>((resolve, reject) => {

    const cancelar = () => {
      limpar();
      reject(signal?.reason);
    };

    const invalidar = () => {
      limpar();
      reject(consulta.controlador.signal.reason);
    };

    const limpar = () => {
      signal?.removeEventListener("abort", cancelar);
      consulta.controlador.signal.removeEventListener(
        "abort", invalidar
      );
    };

    signal?.addEventListener(
      "abort", cancelar, { once: true }
    );

    consulta.controlador.signal.addEventListener(
      "abort", invalidar, { once: true }
    );

    if (signal?.aborted) {
      cancelar();
      return;
    }

    if (consulta.controlador.signal.aborted) {
      invalidar();
      return;
    }

    void consulta.promessa.then(

      resposta => {

        limpar();

        if (
          encerrando ||
          consulta.controlador.signal.aborted ||
          signal?.aborted
        ) {
          reject(new Error("Consulta invalidada."));
          return;
        }

        try {
          resolve(resposta.clone());
        } catch (erro) {
          reject(erro);
        }

      },

      erro => {
        limpar();
        reject(erro);
      }

    );

  });

}
