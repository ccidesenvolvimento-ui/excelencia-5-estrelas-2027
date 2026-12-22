"use strict";

const { PERMISSOES, validarEdicao } = require("./validar-edicao-usuario.cjs");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idValido = id => typeof id === "string" && UUID.test(id);
const normalizarId = id => id.toLowerCase();
const lista = (v, validar) => Array.isArray(v) && v.every(validar);

// Exclusivamente server-side: dados vêm da consulta do gateway e contexto
// da sessão revalidada. O resultado é uma indicação de UI, não um token.
function obterAutorizacoesEdicao(contexto, dados, habilitada) {
  if (habilitada !== true || dados?.edicaoDisponivel !== true ||
      contexto?.administrador !== true || !idValido(contexto.usuarioId) ||
      !lista(contexto.filiais, idValido) || !contexto.filiais.length ||
      !lista(contexto.permissoes, p => typeof p === "string") ||
      !contexto.permissoes.includes("Configurações:Visualizar") ||
      !contexto.permissoes.includes("Configurações:Editar") ||
      !Array.isArray(dados.usuarios) || !Array.isArray(dados.filiais)) return [];

  const filiaisGestor = new Set(contexto.filiais.map(normalizarId));
  const filiais = [...new Set(dados.filiais
    .filter(f => idValido(f?.id) && filiaisGestor.has(normalizarId(f.id)))
    .map(f => normalizarId(f.id)))];
  const permissoes = PERMISSOES.filter(p => contexto.permissoes.includes(p));
  const contagem = new Map();
  for (const u of dados.usuarios) {
    if (idValido(u?.id)) {
      const id = normalizarId(u.id);
      contagem.set(id, (contagem.get(id) ?? 0) + 1);
    }
  }
  return dados.usuarios.flatMap(u => {
    if (!idValido(u?.id) || contagem.get(normalizarId(u.id)) !== 1 ||
        normalizarId(u.id) === normalizarId(contexto.usuarioId) ||
        u.administrador !== false || u.ativo !== true ||
        typeof u.nome !== "string" || u.nome.length > 120 ||
        !lista(u.filiais, idValido) || !u.filiais.length || u.filiais.length > 200 ||
        new Set(u.filiais.map(normalizarId)).size !== u.filiais.length ||
        !u.filiais.every(f => filiais.includes(normalizarId(f))) ||
        !lista(u.permissoes, p => typeof p === "string") || !u.permissoes.length ||
        new Set(u.permissoes).size !== u.permissoes.length ||
        !u.permissoes.every(p => permissoes.includes(p)) ||
        !permissoes.some(p => p.endsWith(":Visualizar"))) return [];
    return [{ usuarioId: normalizarId(u.id), filiais: [...filiais], permissoes: [...permissoes] }];
  });
}

// A solicitação também precisa caber no escopo atual do gestor. O banco
// volta a conferir o estado real, identidade e escopo na transação de escrita.
function autorizarEdicao(contexto, dados, entrada, habilitada) {
  const d = validarEdicao(entrada);
  if (!d) return false;
  const capacidade = obterAutorizacoesEdicao(contexto, dados, habilitada)
    .find(a => a.usuarioId === d.usuarioId);
  return Boolean(capacidade &&
    d.filiais.every(f => capacidade.filiais.includes(f)) &&
    d.permissoes.every(p => capacidade.permissoes.includes(p)));
}

module.exports = { obterAutorizacoesEdicao, autorizarEdicao };
