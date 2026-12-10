"use strict";

const crypto = require("node:crypto");

const VALIDADE_MS = 15 * 60 * 1000;

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const SHA256 = /^[a-f0-9]{64}$/;
const IDENTIFICADOR = /^[a-f0-9]{32}$/;

function falhar(mensagem) {

  throw new Error(mensagem);

}

function exigirChave(chave) {

  if (
    !Buffer.isBuffer(chave) ||
    chave.length !== 32
  ) {

    falhar("Chave de Seguranca invalida");

  }

}

function serializar(valor) {

  if (
    valor === null ||
    typeof valor === "string" ||
    typeof valor === "boolean"
  ) {

    return JSON.stringify(valor);

  }

  if (
    typeof valor === "number" &&
    Number.isSafeInteger(valor)
  ) {

    return JSON.stringify(valor);

  }

  if (Array.isArray(valor)) {

    return "[" +
      valor.map(serializar).join(",") +
      "]";

  }

  if (
    valor &&
    typeof valor === "object" &&
    (
      Object.getPrototypeOf(valor) ===
        Object.prototype ||
      Object.getPrototypeOf(valor) === null
    )
  ) {

    return "{" +

      Object.keys(valor)

        .sort()

        .map(chave =>

          JSON.stringify(chave) +
          ":" +
          serializar(valor[chave])

        )

        .join(",") +

      "}";

  }

  falhar("Conteudo nao serializavel");

}

function hash(valor) {

  return crypto

    .createHash("sha256")

    .update(valor)

    .digest("hex");

}

function assinar(conteudo, chave) {

  exigirChave(chave);

  return crypto

    .createHmac("sha256", chave)

    .update(
      "excelencia2027:seguranca:preparacao:v1\n"
    )

    .update(
      serializar(conteudo)
    )

    .digest("hex");

}

function iguais(a, b) {

  if (
    typeof a !== "string" ||
    typeof b !== "string" ||
    !SHA256.test(a) ||
    !SHA256.test(b)
  ) {

    return false;

  }

  return crypto.timingSafeEqual(

    Buffer.from(a, "hex"),

    Buffer.from(b, "hex")

  );

}

function resumir({
  usuarioId,
  buffer,
  lote
}) {

  if (
    typeof usuarioId !== "string" ||
    !UUID.test(usuarioId) ||
    !Buffer.isBuffer(buffer) ||
    buffer.length === 0 ||
    buffer.length > 10 * 1024 * 1024 ||
    !lote ||
    lote.somentePreparacao !== true ||
    lote.fonteFechada !== false ||
    lote.gravacaoExecutada !== false ||
    lote.podeGravar !== false ||
    lote.necessitaRevalidacaoTransacional !== true ||
    lote.coberturaGlobalVerificada !== false ||
    !["acidentes", "advertencias"]
      .includes(lote.tipo) ||
    !UUID.test(lote.empresaId) ||
    !UUID.test(lote.filialId) ||
    !/^2027-(0[1-9]|1[0-2])-01$/
      .test(lote.competencia) ||
    typeof lote.arquivoNome !== "string" ||
    lote.arquivoNome.length < 6 ||
    lote.arquivoNome.length > 200 ||
    !/\.xlsx$/i.test(lote.arquivoNome) ||
    /[/\\\u0000-\u001f]/.test(lote.arquivoNome) ||
    !Array.isArray(lote.registros) ||
    !Array.isArray(lote.participantes) ||
    lote.quantidade !== lote.registros.length ||
    lote.quantidade > 10000 ||
    lote.participantes.length < 1 ||
    lote.participantes.length > 10000
  ) {

    falhar("Lote de Seguranca invalido");

  }

  const sha256 = hash(buffer);

  if (!iguais(sha256, lote.sha256)) {

    falhar("Arquivo original divergente");

  }

  const ids = new Set();

  for (const p of lote.participantes) {

    if (
      !p ||
      !UUID.test(p.colaboradorId) ||
      ids.has(p.colaboradorId) ||
      typeof p.matricula !== "string" ||
      !p.matricula.trim() ||
      !Number.isInteger(p.categoriaId) ||
      p.categoriaId < 1 ||
      p.categoriaId > 8
    ) {

      falhar("Participante inconsistente");

    }

    ids.add(p.colaboradorId);

  }

  const tipoEsperado =
    lote.tipo === "acidentes"
      ? "acidente"
      : "advertencia";

  for (const r of lote.registros) {

    if (
      !r ||
      !ids.has(r.colaboradorId) ||
      r.empresaId !== lote.empresaId ||
      r.filialId !== lote.filialId ||
      r.competencia !== lote.competencia ||
      r.tipo !== tipoEsperado ||
      typeof r.descricao !== "string" ||
      !r.descricao.trim() ||
      r.descricao.length > 2000
    ) {

      falhar("Ocorrencia inconsistente");

    }

  }

  return {

    usuarioId,

    tipo: lote.tipo,

    empresaId: lote.empresaId,

    filialId: lote.filialId,

    competencia: lote.competencia,

    arquivoNome: lote.arquivoNome,

    sha256,

    quantidade: lote.quantidade,

    totalParticipantes:
      lote.participantes.length,

    resumoRegistros: hash(
      serializar(lote.registros)
    ),

    resumoParticipantes: hash(
      serializar(lote.participantes)
    )

  };

}

function criarPreparacaoSeguranca({
  usuarioId,
  buffer,
  lote,
  chave,
  agora = Date.now()
}) {

  exigirChave(chave);

  if (
    !Number.isSafeInteger(agora) ||
    agora <= 0 ||
    !Number.isSafeInteger(
      agora + VALIDADE_MS
    )
  ) {

    falhar("Instante de emissao invalido");

  }

  const conteudo = {

    versao: 1,

    identificador: crypto
      .randomBytes(16)
      .toString("hex"),

    ...resumir({

      usuarioId,
      buffer,
      lote

    }),

    emitidoEm: agora,

    expiraEm: agora + VALIDADE_MS

  };

  return {

    ...conteudo,

    assinatura: assinar(
      conteudo,
      chave
    )

  };

}

function validarPreparacaoSeguranca({
  preparacao,
  usuarioId,
  buffer,
  lote,
  chave,
  agora = Date.now()
}) {

  exigirChave(chave);

  if (
    !preparacao ||
    typeof preparacao !== "object" ||
    !Number.isSafeInteger(agora)
  ) {

    falhar("Preparacao ausente ou invalida");

  }

  const {

    assinatura,
    ...conteudo

  } = preparacao;

  if (
    !iguais(
      assinatura,
      assinar(conteudo, chave)
    )
  ) {

    falhar("Integridade da preparacao invalida");

  }

  if (
    conteudo.versao !== 1 ||
    !IDENTIFICADOR.test(
      conteudo.identificador
    ) ||
    !Number.isSafeInteger(
      conteudo.emitidoEm
    ) ||
    !Number.isSafeInteger(
      conteudo.expiraEm
    ) ||
    conteudo.expiraEm -
      conteudo.emitidoEm !== VALIDADE_MS ||
    conteudo.emitidoEm > agora ||
    agora >= conteudo.expiraEm
  ) {

    falhar("Preparacao expirada ou temporalmente invalida");

  }

  const esperado = {

    versao: 1,

    identificador:
      conteudo.identificador,

    ...resumir({

      usuarioId,
      buffer,
      lote

    }),

    emitidoEm: conteudo.emitidoEm,

    expiraEm: conteudo.expiraEm

  };

  if (
    serializar(conteudo) !==
      serializar(esperado)
  ) {

    falhar("Preparacao divergente do lote reconstruido");

  }

  return {

    identificador:
      conteudo.identificador,

    integridadeLocalVerificada: true,

    necessitaPersistencia: true,

    necessitaRevalidacaoTransacional: true,

    gravacaoExecutada: false,

    podeGravar: false

  };

}

module.exports = {

  VALIDADE_MS,

  criarPreparacaoSeguranca,

  validarPreparacaoSeguranca

};
