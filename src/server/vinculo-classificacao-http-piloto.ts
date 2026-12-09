import "server-only";

type Contexto = {
  usuarioId: string;
  administrador: boolean;
  filiais: string[];
  permissoes: string[];
};

type Finalidade =
  "confirmacao" |
  "recuperacao";

export type ReferenciaClassificacaoAssinada = {
  colaboradorId: string;
  operacaoId: string;
  comprovante: string;
};

export async function validarVinculoClassificacaoHttp({
  entrada,
  contexto,
  finalidade
}: {
  entrada: unknown;
  contexto: Contexto;
  finalidade: Finalidade;
}) {

  if (
    !contexto ||
    contexto.administrador !== true ||
    !contexto.permissoes.includes("RH0034:Visualizar") ||
    !contexto.permissoes.includes("RH0034:Editar") ||
    contexto.filiais.length === 0 ||
    !entrada ||
    typeof entrada !== "object" ||
    Array.isArray(entrada)
  ) {
    throw new Error("Operação não autorizada.");
  }

  const dados =
    entrada as Record<string, unknown>;

  const campos =
    finalidade === "confirmacao"
      ? [
          "colaboradorId",
          "operacaoId",
          "comprovante",
          "decisao",
          "motivo"
        ]
      : [
          "colaboradorId",
          "operacaoId",
          "comprovante"
        ];

  if (
    Object.keys(dados).length !== campos.length ||
    Object.keys(dados).some(
      campo => !campos.includes(campo)
    ) ||
    typeof dados.colaboradorId !== "string" ||
    typeof dados.operacaoId !== "string" ||
    typeof dados.comprovante !== "string" ||
    dados.comprovante.length > 2048
  ) {
    throw new Error("Referência inválida.");
  }

  const {
    obterChaveClassificacaoPiloto
  } = require(
    "../../scripts/rh0034/configuracao-classificacao-piloto.cjs"
  );

  const {
    verificarComprovanteConfirmacao,
    verificarComprovanteRecuperacao
  } = require(
    "../../scripts/rh0034/vinculo-classificacao-piloto.cjs"
  );

  const chave =
    obterChaveClassificacaoPiloto(process.env);

  const referencia = {
    colaboradorId: dados.colaboradorId,
    operacaoId: dados.operacaoId
  };

  const comum = {
    chave,
    usuarioId: contexto.usuarioId,
    filiais: contexto.filiais,
    referencia,
    comprovante: dados.comprovante
  };

  const decisao = {
    colaboradorId: dados.colaboradorId,
    decisao: dados.decisao,
    motivo: dados.motivo
  };

  const vinculo =
    finalidade === "confirmacao"
      ? verificarComprovanteConfirmacao({
          ...comum,
          entrada: decisao
        })
      : verificarComprovanteRecuperacao(comum);

  if (
    vinculo.vinculoVerificado !== true ||
    vinculo.usuarioId !== contexto.usuarioId ||
    vinculo.colaboradorId !== referencia.colaboradorId ||
    vinculo.operacaoId !== referencia.operacaoId ||
    !contexto.filiais.includes(vinculo.filialId) ||
    vinculo.podeGravar !== false ||
    vinculo.gravacaoExecutada !== false
  ) {
    throw new Error("Vínculo inconsistente.");
  }

  return Object.freeze({
    referencia,
    filialId: vinculo.filialId as string,
    contextoVerificado: Object.freeze({
      usuarioId: contexto.usuarioId,
      filialId: vinculo.filialId as string,
      colaboradorId: referencia.colaboradorId,
      operacaoId: referencia.operacaoId,
      finalidade,
      ...(finalidade === "confirmacao"
        ? { expiraEm: vinculo.expiraEm }
        : {})
    }),
    entrada:
      finalidade === "confirmacao"
        ? {
            ...decisao,
            operacaoId: referencia.operacaoId
          }
        : referencia
  });

}
