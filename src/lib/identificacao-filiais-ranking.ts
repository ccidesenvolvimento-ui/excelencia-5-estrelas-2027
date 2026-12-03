/**
 * Identificação nominal das filiais.
 * O nome é apenas apresentação; o ID continua sendo
 * a chave de autorização e filtragem.
 */

export type FilialRanking = {
  id: string;
  nome: string;
};

export function validarFiliaisRanking(
  registros: readonly FilialRanking[],
  autorizadas: ReadonlySet<string>,
  utilizadas: readonly string[]
): FilialRanking[] {

  const mapa = new Map<string, FilialRanking>();

  for (const registro of registros) {

    if (
      !registro ||
      typeof registro.id !== "string" ||
      !registro.id ||
      typeof registro.nome !== "string" ||
      !registro.nome.trim() ||
      mapa.has(registro.id)
    ) {
      throw new Error("Cadastro de filial inválido");
    }

    if (!autorizadas.has(registro.id)) {
      throw new Error("Filial fora do escopo autorizado");
    }

    mapa.set(registro.id, {
      id: registro.id,
      nome: registro.nome.trim()
    });
  }

  for (const id of utilizadas) {

    if (!autorizadas.has(id)) {
      throw new Error("Filial fora do escopo autorizado");
    }

    if (!mapa.has(id)) {
      throw new Error("Identificação nominal da filial ausente");
    }
  }

  return [...mapa.values()].sort((a, b) =>
    a.nome.localeCompare(b.nome, "pt-BR") ||
    a.id.localeCompare(b.id)
  );
}

export function nomeFilialRanking(
  filiais: readonly FilialRanking[] | undefined,
  filialId: string
): string {

  return filiais?.find(f => f.id === filialId)?.nome
    ?? "Filial não identificada";
}

export function rotuloFiltroFilial(
  filiais: readonly FilialRanking[],
  filialId: string
): string {

  const nome = nomeFilialRanking(
    filiais,
    filialId
  );

  const repetidas = filiais.filter(f =>
    f.nome.localeCompare(
      nome,
      "pt-BR",
      { sensitivity: "base" }
    ) === 0
  );

  if (repetidas.length > 1) {
    return `${nome} (${filialId})`;
  }

  return nome;
}
