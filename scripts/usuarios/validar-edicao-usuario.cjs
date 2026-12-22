"use strict";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PERMISSOES = Object.freeze([
  "Visão geral:Visualizar",
  "Ranking e relatórios:Visualizar",
  "Ranking e relatórios:Exportar",
  "Pendências:Visualizar",
  "Pendências:Exportar",
  "Importações:Visualizar",
  "Importações:Importar",
  "importar:acidentes",
  "importar:advertencias",
  "importar:produtividade",
  "importar:dirigibilidade",
  "importar:jornada",
  "importar:treinamentos"
]);

function objetoExato(valor, chaves) {
  return (
    valor !== null &&
    typeof valor === "object" &&
    !Array.isArray(valor) &&
    Object.keys(valor).length === chaves.length &&
    chaves.every(
      k => Object.prototype.hasOwnProperty.call(valor, k)
    )
  );
}

function filiaisValidas(valor) {
  return (
    Array.isArray(valor) &&
    valor.length >= 1 &&
    valor.length <= 200 &&
    valor.every(
      f => typeof f === "string" && UUID.test(f)
    ) &&
    new Set(valor.map(f => f.toLowerCase())).size
      === valor.length
  );
}

function permissoesValidas(valor) {
  return (
    Array.isArray(valor) &&
    valor.length >= 1 &&
    valor.length <= PERMISSOES.length &&
    valor.every(
      p => typeof p === "string" &&
        PERMISSOES.includes(p)
    ) &&
    new Set(valor).size === valor.length
  );
}

function combinacaoValida(permissoes) {

  const possui = p => permissoes.includes(p);

  if (!permissoes.some(p => p.endsWith(":Visualizar"))) {
    return false;
  }

  if (
    permissoes.some(p => p.startsWith("importar:")) &&
    (
      !possui("Importações:Visualizar") ||
      !possui("Importações:Importar")
    )
  ) {
    return false;
  }

  for (const [acao, visualizacao] of [
    [
      "Ranking e relatórios:Exportar",
      "Ranking e relatórios:Visualizar"
    ],
    [
      "Pendências:Exportar",
      "Pendências:Visualizar"
    ],
    [
      "Importações:Importar",
      "Importações:Visualizar"
    ]
  ]) {
    if (possui(acao) && !possui(visualizacao)) {
      return false;
    }
  }

  return true;
}

function validarEdicao(dados) {

  if (!objetoExato(dados, [
    "usuarioId",
    "nome",
    "filiais",
    "permissoes",
    "estadoEsperado"
  ])) {
    return null;
  }

  if (
    typeof dados.usuarioId !== "string" ||
    !UUID.test(dados.usuarioId) ||
    typeof dados.nome !== "string" ||
    dados.nome.trim().length < 3 ||
    dados.nome.length > 120 ||
    /[\u0000-\u001f\u007f]/.test(dados.nome) ||
    !filiaisValidas(dados.filiais) ||
    !permissoesValidas(dados.permissoes) ||
    !combinacaoValida(dados.permissoes)
  ) {
    return null;
  }

  const estado = dados.estadoEsperado;

  if (
    !objetoExato(estado, [
      "nome",
      "administrador",
      "ativo",
      "filiais",
      "permissoes"
    ]) ||
    typeof estado.nome !== "string" ||
    estado.nome.length > 120 ||
    estado.administrador !== false ||
    estado.ativo !== true ||
    !filiaisValidas(estado.filiais) ||
    !permissoesValidas(estado.permissoes)
  ) {
    return null;
  }

  return {
    usuarioId: dados.usuarioId.toLowerCase(),
    nome: dados.nome.trim(),
    filiais: dados.filiais.map(
      f => f.toLowerCase()
    ).sort(),
    permissoes: [...dados.permissoes],

    estadoEsperado: {
      nome: estado.nome,
      administrador: false,
      ativo: true,
      filiais: estado.filiais.map(
        f => f.toLowerCase()
      ).sort(),

      // Preserva a ordenacao devolvida pelo PostgreSQL.
      permissoes: [...estado.permissoes]
    }
  };
}

function validarRetornoEdicao(retorno, entrada) {

  if (
    !objetoExato(retorno, [
      "usuarioId",
      "alterado",
      "estado"
    ]) ||
    retorno.usuarioId !== entrada.usuarioId ||
    typeof retorno.alterado !== "boolean"
  ) {
    return false;
  }

  const e = retorno.estado;

  return (
    objetoExato(e, [
      "nome",
      "administrador",
      "ativo",
      "filiais",
      "permissoes"
    ]) &&
    e.nome === entrada.nome &&
    e.administrador === false &&
    e.ativo === true &&
    filiaisValidas(e.filiais) &&
    permissoesValidas(e.permissoes) &&
    JSON.stringify([...e.filiais].sort()) ===
      JSON.stringify([...entrada.filiais].sort()) &&
    JSON.stringify([...e.permissoes].sort()) ===
      JSON.stringify([...entrada.permissoes].sort())
  );
}

module.exports = {
  PERMISSOES,
  validarEdicao,
  validarRetornoEdicao
};
