export type AcaoClassificacao =
  "confirmacao" | "conciliacao";

type Bloqueio = Readonly<{
  acao: AcaoClassificacao;
  token: symbol;
}>;

let atual: Bloqueio | null = null;

export function consultarBloqueioClassificacao():
  AcaoClassificacao | null {

  return atual?.acao ?? null;

}

export function adquirirBloqueioClassificacao(
  acao: AcaoClassificacao
): Bloqueio | null {

  if (
    acao !== "confirmacao" &&
    acao !== "conciliacao"
  ) {
    throw new Error("Acao invalida.");
  }

  if (atual !== null) return null;

  atual = Object.freeze({
    acao,
    token: Symbol(acao)
  });

  return atual;

}

export function liberarBloqueioClassificacao(
  bloqueio: Bloqueio
): boolean {

  if (
    atual === null ||
    atual !== bloqueio
  ) {
    return false;
  }

  atual = null;

  return true;

}
