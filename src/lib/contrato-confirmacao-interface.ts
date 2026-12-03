export type PreparacaoConfirmavel = {
  tipo: string;
  quantidade: number;
  integridadeLocalVerificada: true;
  coberturaGlobalVerificada: false;
  necessitaRevalidacaoTransacional: true;
  podeConfirmar: false;
  gravacaoExecutada: false;
  preparacaoId?: string;
  expiraEm?: number;
  persistenciaConfirmada?: true;
};

export type ComprovanteConfirmacao = {
  tipo: string;
  preparacaoId: string;
  importacaoId: string;
  inseridos: number;
  preparacaoConsumida: true;
  gravacaoExecutada: true;
};

export type ResultadoConfirmacao =
  | {
      estado: "confirmada";
      comprovante: ComprovanteConfirmacao;
    }
  | {
      estado: "rejeitada";
      mensagem: string;
    }
  | {
      estado: "indeterminada";
      mensagem: string;
    };

export function avaliarConfirmacaoInterface(
  preparacao: PreparacaoConfirmavel | null,
  contexto: {
    ambienteTesteAutorizado: boolean;
    cienciaResponsavel: boolean;
    ocupado: boolean;
    confirmacaoAnterior: boolean;
    necessitaConciliacao: boolean;
    agora: number;
  }
): { habilitada: boolean; motivo: string } {

  const bloquear = (motivo: string) => ({
    habilitada: false,
    motivo,
  });

  if (contexto.necessitaConciliacao) {
    return bloquear(
      "Existe uma confirmação pendente de conciliação."
    );
  }

  if (contexto.confirmacaoAnterior) {
    return bloquear(
      "Esta importação já foi confirmada."
    );
  }

  if (contexto.ambienteTesteAutorizado !== true) {
    return bloquear(
      "Confirmação indisponível neste ambiente."
    );
  }

  if (contexto.ocupado) {
    return bloquear(
      "Existe uma operação em andamento."
    );
  }

  if (
    !preparacao ||
    preparacao.persistenciaConfirmada !== true ||
    preparacao.integridadeLocalVerificada !== true ||
    preparacao.coberturaGlobalVerificada !== false ||
    preparacao.necessitaRevalidacaoTransacional !== true ||
    preparacao.podeConfirmar !== false ||
    preparacao.gravacaoExecutada !== false ||
    !Number.isSafeInteger(preparacao.quantidade) ||
    preparacao.quantidade < 1 ||
    typeof preparacao.preparacaoId !== "string" ||
    !/^[a-f0-9]{32}$/.test(preparacao.preparacaoId)
  ) {
    return bloquear(
      "É necessária uma preparação persistida e válida."
    );
  }

  if (
    !Number.isSafeInteger(contexto.agora) ||
    typeof preparacao.expiraEm !== "number" ||
    !Number.isSafeInteger(preparacao.expiraEm) ||
    preparacao.expiraEm <= contexto.agora
  ) {
    return bloquear(
      "Preparação expirada. Realize uma nova preparação."
    );
  }

  if (contexto.cienciaResponsavel !== true) {
    return bloquear(
      "Confirme que revisou os dados da importação."
    );
  }

  return {
    habilitada: true,
    motivo: "",
  };
}

export function interpretarConfirmacaoInterface(
  status: number,
  dados: unknown,
  esperada: {
    tipo: string;
    preparacaoId: string;
    quantidade: number;
  }
): ResultadoConfirmacao {

  const indeterminada = (): ResultadoConfirmacao => ({
    estado: "indeterminada",
    mensagem:
      "Não foi possível determinar o resultado da importação. " +
      "Não reenvie a planilha antes da conciliação.",
  });

  if (!dados || typeof dados !== "object") {
    return indeterminada();
  }

  const d = dados as Record<string, unknown>;

  if (
    d.resultadoIndeterminado === true ||
    d.necessitaConciliacao === true
  ) {
    return indeterminada();
  }

  if (status === 200) {

    if (
      d.tipo !== esperada.tipo ||
      d.preparacaoId !== esperada.preparacaoId ||
      typeof d.importacaoId !== "string" ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
        .test(d.importacaoId) ||
      !Number.isSafeInteger(d.inseridos) ||
      d.inseridos !== esperada.quantidade ||
      esperada.quantidade < 1 ||
      d.preparacaoConsumida !== true ||
      d.gravacaoExecutada !== true
    ) {
      return indeterminada();
    }

    return {
      estado: "confirmada",
      comprovante: {
        tipo: esperada.tipo,
        preparacaoId: esperada.preparacaoId,
        importacaoId: d.importacaoId,
        inseridos: esperada.quantidade,
        preparacaoConsumida: true,
        gravacaoExecutada: true,
      },
    };
  }

  // Somente uma resposta explicita de rejeicao
  // permite classificar a tentativa como nao gravada.

  if (
    [401, 403, 409, 413, 415, 422, 503].includes(status) &&
    d.gravacaoExecutada === false &&
    typeof d.erro === "string"
  ) {
    return {
      estado: "rejeitada",
      mensagem: d.erro,
    };
  }

  return indeterminada();
}
