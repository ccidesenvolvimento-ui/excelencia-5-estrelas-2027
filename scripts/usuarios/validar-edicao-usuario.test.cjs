"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  validarEdicao,
  validarRetornoEdicao
} = require("./validar-edicao-usuario.cjs");

const FILIAL =
  "92000000-0000-4000-8000-000000000001";

const USUARIO =
  "93000000-0000-4000-8000-000000000002";

const VISUALIZAR = "Visão geral:Visualizar";

function entrada() {

  return {
    usuarioId: USUARIO,
    nome: "Usuario alterado",
    filiais: [FILIAL],
    permissoes: [VISUALIZAR],
    estadoEsperado: {
      nome: "Usuario editavel",
      administrador: false,
      ativo: true,
      filiais: [FILIAL],
      permissoes: [VISUALIZAR]
    }
  };

}

function retorno() {

  return {
    usuarioId: USUARIO,
    alterado: true,
    estado: {
      nome: "Usuario alterado",
      administrador: false,
      ativo: true,
      filiais: [FILIAL],
      permissoes: [VISUALIZAR]
    }
  };

}

test("Edicao valida", () => {

  assert.deepEqual(
    validarEdicao(entrada()),
    entrada()
  );

});

for (const [nome, modificar] of [

  ["Entrada nula", () => null],

  ["Entrada array", () => []],

  ["Identificador invalido",
    d => ({ ...d, usuarioId: "invalido" })],

  ["Nome curto",
    d => ({ ...d, nome: "AB" })],

  ["Nome com caractere de controle",
    d => ({ ...d, nome: "Teste\nusuario" })],

  ["Filiais vazias",
    d => ({ ...d, filiais: [] })],

  ["Filiais duplicadas",
    d => ({ ...d, filiais: [FILIAL, FILIAL] })],

  ["Permissoes vazias",
    d => ({ ...d, permissoes: [] })],

  ["Permissao administrativa",
    d => ({
      ...d,
      permissoes: ["Configurações:Editar"]
    })],

  ["Permissoes duplicadas",
    d => ({
      ...d,
      permissoes: [VISUALIZAR, VISUALIZAR]
    })],

  ["Importacao sem permissoes base",
    d => ({
      ...d,
      permissoes: [
        VISUALIZAR,
        "importar:produtividade"
      ]
    })],

  ["Exportacao sem visualizacao",
    d => ({
      ...d,
      permissoes: [
        VISUALIZAR,
        "Ranking e relatórios:Exportar"
      ]
    })],

  ["Estado esperado ausente",
    d => ({ ...d, estadoEsperado: null })],

  ["Conta administrativa",
    d => ({
      ...d,
      estadoEsperado: {
        ...d.estadoEsperado,
        administrador: true
      }
    })],

  ["Conta inativa",
    d => ({
      ...d,
      estadoEsperado: {
        ...d.estadoEsperado,
        ativo: false
      }
    })],

  ["Campo adicional administrador",
    d => ({ ...d, administrador: true })],

  ["Campo adicional email",
    d => ({ ...d, email: "teste@example.invalid" })],

  ["Campo adicional senha",
    d => ({ ...d, senha: "ficticia" })]

]) {

  test(nome, () => {

    assert.equal(
      validarEdicao(modificar(entrada())),
      null
    );

  });

}

test("Retorno consistente do banco", () => {

  assert.equal(
    validarRetornoEdicao(retorno(), entrada()),
    true
  );

});

test("Retorno de outro usuario rejeitado", () => {

  assert.equal(
    validarRetornoEdicao({
      ...retorno(),
      usuarioId: FILIAL
    }, entrada()),
    false
  );

});

test("Elevacao inesperada rejeitada", () => {

  const r = retorno();

  r.estado.administrador = true;

  assert.equal(
    validarRetornoEdicao(r, entrada()),
    false
  );

});

test("Permissoes inconsistentes rejeitadas", () => {

  const r = retorno();

  r.estado.permissoes = [
    "Ranking e relatórios:Visualizar"
  ];

  assert.equal(
    validarRetornoEdicao(r, entrada()),
    false
  );

});

// Validacoes complementares.

test("Normalizacao do nome", () => {

  const d = entrada();

  d.nome = "  Usuario alterado  ";

  assert.equal(
    validarEdicao(d).nome,
    "Usuario alterado"
  );

});

test("Estado anterior preservado sem mutacao", () => {

  const d = entrada();

  const anterior = structuredClone(d);

  validarEdicao(d);

  assert.deepEqual(d, anterior);

});

test("Retorno sem alteracao permitido", () => {

  assert.equal(
    validarRetornoEdicao({
      ...retorno(),
      alterado: false
    }, entrada()),
    true
  );

});

test("Retorno com filial divergente rejeitado", () => {

  const r = retorno();

  r.estado.filiais = [
    "92000000-0000-4000-8000-000000000002"
  ];

  assert.equal(
    validarRetornoEdicao(r, entrada()),
    false
  );

});

test("Retorno com estado inativo rejeitado", () => {

  const r = retorno();

  r.estado.ativo = false;

  assert.equal(
    validarRetornoEdicao(r, entrada()),
    false
  );

});

test("Retorno com campo inesperado rejeitado", () => {

  assert.equal(
    validarRetornoEdicao({
      ...retorno(),
      senha: "ficticia"
    }, entrada()),
    false
  );

});
