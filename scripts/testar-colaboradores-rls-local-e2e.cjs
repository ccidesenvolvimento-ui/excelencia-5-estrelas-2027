"use strict";

// E2E exclusivo de GitHub Actions.
// GoTrue + PostgREST + PostgreSQL locais.
// Nunca executar contra Supabase Cloud ou banco corporativo.

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { createClient } = require("@supabase/supabase-js");

assert.equal(process.env.GITHUB_ACTIONS, "true");
assert.equal(process.env.CI, "true");
assert.equal(
  process.env.SUPABASE_URL,
  "http://127.0.0.1:54321"
);

const url = process.env.SUPABASE_URL;
const anon = process.env.SUPABASE_ANON_KEY;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;

assert.ok(anon && service && anon !== service);
assert.ok(
  !process.env.SUPABASE_PROJECT_REF,
  "Referencia Cloud proibida neste teste"
);

const prefixo = crypto.randomBytes(6).toString("hex");
const senha = "E5-Descartavel-2027-" + prefixo;

const config = {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
};

const admin = createClient(url, service, config);
const novoCliente = () => createClient(url, anon, config);

const ids = {
  empresa: "63000000-0000-4000-8000-000000000010",
  filialA: "63000000-0000-4000-8000-000000000011",
  filialB: "63000000-0000-4000-8000-000000000012",
  colaboradorA: "63000000-0000-4000-8000-000000000021",
  colaboradorB: "63000000-0000-4000-8000-000000000022"
};

const perfis = [
  ["adminA", "Administrador A", true, true, ids.filialA, true],
  ["adminB", "Administrador B", true, true, ids.filialB, true],
  ["semPermissao", "Usuario sem permissao", false, true, ids.filialA, false],
  ["inativo", "Administrador inativo", true, false, ids.filialA, true]
];

function validarUuid(valor) {
  assert.match(valor, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
  return valor;
}

async function checar(promise, descricao) {
  const { data, error } = await promise;

  if (error) {
    throw new Error(
      descricao + ": " + error.code + " " + error.message
    );
  }

  return data;
}

async function executar() {
  const usuarios = {};

  for (const [papel] of perfis) {
    const email = `e5-rls-${prefixo}-${papel}@example.test`;

    const resultado = await checar(
      admin.auth.admin.createUser({
        email,
        password: senha,
        email_confirm: true
      }),
      "Criar identidade " + papel
    );

    usuarios[papel] = {
      email,
      id: validarUuid(resultado.user.id)
    };
  }

  const perfisSql = perfis.map(
    ([papel, nome, administrador, ativo, filial, permissao]) => {
      const usuario = usuarios[papel].id;

      let sql = `
INSERT INTO public.perfis
(usuario_id,nome,administrador,ativo)
VALUES
('${usuario}','${nome}',${administrador},${ativo});

INSERT INTO public.filiais_usuario
(usuario_id,filial_id)
VALUES ('${usuario}','${filial}');
`;

      if (permissao) {
        sql += `
INSERT INTO public.permissoes_usuario
(usuario_id,permissao)
VALUES ('${usuario}','Visão geral:Visualizar');
`;
      }

      return sql;
    }
  ).join("\n");

  const sql = `
BEGIN;

INSERT INTO public.empresas(id,codigo,nome)
VALUES
('${ids.empresa}','E5-RLS-CI','Empresa ficticia de teste');

INSERT INTO public.filiais(id,empresa_id,codigo,nome)
VALUES
('${ids.filialA}','${ids.empresa}','E5-A','Filial A ficticia'),
('${ids.filialB}','${ids.empresa}','E5-B','Filial B ficticia');

${perfisSql}

INSERT INTO public.colaboradores
(id,empresa_id,matricula,nome,filial_id)
VALUES
('${ids.colaboradorA}','${ids.empresa}','E5-A01','Colaborador A ficticio','${ids.filialA}'),
('${ids.colaboradorB}','${ids.empresa}','E5-B01','Colaborador B ficticio','${ids.filialB}');

COMMIT;
`;

  const containers = execFileSync(
    "docker",
    [
      "ps",
      "--filter",
      "name=supabase_db_",
      "--format",
      "{{.Names}}"
    ],
    { encoding: "utf8" }
  ).trim().split("\n").filter(Boolean);

  const encontrados = containers.filter(nome =>
    nome.includes("excelencia-5-estrelas-2027")
  );

  assert.equal(
    encontrados.length,
    1,
    "Exige exatamente um banco Supabase local de CI"
  );

  execFileSync(
    "docker",
    [
      "exec", "-i", encontrados[0],
      "psql", "-X", "-U", "postgres", "-d", "postgres",
      "-v", "ON_ERROR_STOP=1", "-q"
    ],
    {
      input: sql,
      stdio: ["pipe", "pipe", "pipe"]
    }
  );

  const clientes = {};

  for (const [papel] of perfis) {
    const cliente = novoCliente();

    const sessao = await checar(
      cliente.auth.signInWithPassword({
        email: usuarios[papel].email,
        password: senha
      }),
      "Login " + papel
    );

    assert.equal(sessao.user.id, usuarios[papel].id);

    const identidade = await checar(
      cliente.auth.getUser(),
      "Confirmar identidade " + papel
    );

    assert.equal(identidade.user.id, usuarios[papel].id);
    clientes[papel] = cliente;
  }

  const listar = cliente =>
    cliente.from("colaboradores")
      .select("id,filial_id,nome")
      .order("nome");

  const a = await checar(listar(clientes.adminA), "Consultar A");

  assert.deepEqual(
    a.map(item => item.id),
    [ids.colaboradorA]
  );
  console.log("APROVADO: administrador A isolado na filial A");

  const b = await checar(listar(clientes.adminB), "Consultar B");

  assert.deepEqual(
    b.map(item => item.id),
    [ids.colaboradorB]
  );
  console.log("APROVADO: administrador B isolado na filial B");

  const cruzadoA = await checar(
    clientes.adminA.from("colaboradores")
      .select("id")
      .eq("id", ids.colaboradorB),
    "A consultando B"
  );

  const cruzadoB = await checar(
    clientes.adminB.from("colaboradores")
      .select("id")
      .eq("id", ids.colaboradorA),
    "B consultando A"
  );

  assert.equal(cruzadoA.length, 0);
  assert.equal(cruzadoB.length, 0);
  console.log("APROVADO: consultas cruzadas bloqueadas por RLS");

  const semPermissao = await checar(
    listar(clientes.semPermissao),
    "Consulta sem permissao corporativa"
  );

  assert.deepEqual(
    semPermissao.map(item => item.id),
    [ids.colaboradorA]
  );

  const concessoes = await checar(
    clientes.semPermissao.from("permissoes_usuario")
      .select("permissao"),
    "Conferir permissoes"
  );

  assert.equal(concessoes.length, 0);
  console.log(
    "APROVADO: RLS limita filial; autorizacao funcional cabe ao handler"
  );

  const inativo = await checar(
    listar(clientes.inativo),
    "Consulta de perfil inativo"
  );

  assert.equal(inativo.length, 0);
  console.log("APROVADO: perfil inativo sem leitura");

  const respostaAnonima = await novoCliente()
    .from("colaboradores")
    .select("id");

  assert.ok(
    respostaAnonima.error || respostaAnonima.data?.length === 0,
    "Anonimo nao pode visualizar colaboradores"
  );
  console.log("APROVADO: cliente anonimo sem leitura");

  console.log(
    "RESULTADO: 6 grupos de verificacoes E2E aprovados"
  );

  // Disponibiliza as mesmas identidades para o E2E HTTP,
  // exclusivamente no runner descartavel e apos validar o RLS.
  if (process.env.E5_COLABORADORES_HTTP_FIXTURE === "true") {
    assert.equal(process.env.GITHUB_ACTIONS, "true");
    assert.equal(process.env.CI, "true");
    assert.equal(url, "http://127.0.0.1:54321");

    const caminhoFixture =
      "/tmp/e5-colaboradores-http-fixture.json";

    const fs = require("node:fs");

    fs.writeFileSync(
      caminhoFixture,
      JSON.stringify({ usuarios, senha, ids }),
      { encoding: "utf8", mode: 0o600, flag: "wx" }
    );

    console.log(
      "APROVADO: fixture HTTP ficticia criada no runner"
    );
  }
}

executar().catch(error => {
  console.error("FALHA E2E:", error.message);
  process.exitCode = 1;
});
