const ESCOPO_VALIDO = /^[a-f0-9]{64}$/;

const PREFIXO =
  "excelencia-2027:piloto:confirmacao:v2";

export const TRAVA_CONFIRMACAO_PILOTO =
  `${PREFIXO}:trava`;

export function chavePendenciaPorUsuario(
  escopo: unknown
): string {

  if (
    typeof escopo !== "string" ||
    !ESCOPO_VALIDO.test(escopo)
  ) {
    throw new Error(
      "Escopo de armazenamento invalido."
    );
  }

  return `${PREFIXO}:${escopo}:pendencia`;
}

export function interpretarEscopoSessao(
  dados: unknown
): string {

  if (
    !dados ||
    typeof dados !== "object" ||
    Array.isArray(dados)
  ) {
    throw new Error("Sessao invalida.");
  }

  const d = dados as Record<string, unknown>;

  if (
    d.autenticado !== true ||
    !Array.isArray(d.permissoes) ||
    !d.permissoes.includes("Importações:Visualizar") ||
    !Array.isArray(d.filiais) ||
    d.filiais.length === 0
  ) {
    throw new Error(
      "Sessao nao autorizada para importacoes."
    );
  }

  return chavePendenciaPorUsuario(
    d.escopoArmazenamento
  );
}

export async function comTravaConfirmacao<T>(
  executar: () => Promise<T>
): Promise<T> {

  if (
    typeof navigator === "undefined" ||
    typeof navigator.locks?.request !== "function"
  ) {
    throw new Error(
      "Trava segura indisponivel neste navegador."
    );
  }

  return navigator.locks.request(
    TRAVA_CONFIRMACAO_PILOTO,
    {
      mode: "exclusive",
      ifAvailable: true,
    },
    async trava => {

      if (!trava) {
        throw new Error(
          "Existe uma confirmacao em outra aba."
        );
      }

      return executar();
    }
  );
}
