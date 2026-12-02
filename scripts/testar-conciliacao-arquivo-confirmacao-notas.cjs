"use strict";

const assert = require("node:assert/strict");

const {
  conciliarArquivoConfirmacaoNotas,
} = require(
  "./importacoes/conciliar-arquivo-confirmacao-notas.cjs"
);

const USUARIO =
  "77000000-0000-4000-8000-000000000021";

const FILIAL =
  "77000000-0000-4000-8000-000000000011";

const EMPRESA =
  "77000000-0000-4000-8000-000000000010";

const nomes = [
  "Florestal",
  "Sucro",
  "Mineração",
  "Bebidas",
  "Rodoviário – Cavalo Mecânico",
  "Motoristas de Truck/Toco",
  "E-commerce",
  "Operadores de Máquinas e Tratores",
];

function arquivo(opcoes = {}) {
  return {
    tipo: "produtividade",
    arquivoNome: "produtividade.xlsx",
    sha256: "a".repeat(64),
    total: 1,
    registros: [{
      linha: 3,
      competencia: "2027-01-01",
      segmento: opcoes.segmento ?? "Florestal",
      filial: "001",
      nome: "PESSOA FICTICIA",
      matricula: "0001",
      nota: 85.29,
      fonteDirigibilidade: null,
    }],
    somentePreparacao: true,
    necessitaConciliacao: true,
    necessitaRevalidacaoTransacional: true,
    coberturaGlobalVerificada: false,
    podeGravar: false,
    gravacaoExecutada: false,
  };
}

function catalogos(opcoes = {}) {
  return {
    paginasCompletas:
      opcoes.paginasCompletas ?? true,
    somenteLeitura: true,
    coberturaGlobalVerificada: false,
    filiaisAutorizadas: [FILIAL],
    filiais: [{
      id: FILIAL,
      empresa_id: EMPRESA,
      codigo: "001",
      nome: "FILIAL FICTICIA",
    }],
    colaboradores: [{
      id: USUARIO,
      empresa_id: EMPRESA,
      filial_id: FILIAL,
      matricula: "0001",
      nome: "PESSOA FICTICIA",
      participa_programa:
        opcoes.participa ?? true,
      categoria_id: 2,
    }],
    categorias: nomes.map((nome, i) => ({
      id: i + 1,
      nome,
    })),
    historicos: opcoes.historicos ?? [{
      colaborador_id: USUARIO,
      categoria_id: 1,
      origem: "manual",
      competencia_inicio: "2027-01-01",
      competencia_fim: "2027-01-31",
    }],
  };
}

function executar() {
  const resultado = conciliarArquivoConfirmacaoNotas(
    arquivo(),
    catalogos()
  );

  assert.equal(resultado.quantidade, 1);
  assert.equal(resultado.registros.length, 1);
  assert.equal(
    resultado.registros[0].colaboradorId,
    USUARIO
  );
  assert.equal(
    resultado.registros[0].filialId,
    FILIAL
  );
  assert.equal(
    resultado.registros[0].nota,
    85.29
  );
  assert.equal(
    resultado.registros[0].segmento,
    "Florestal"
  );
  assert.equal(
    resultado.prontoParaRevalidacaoTransacional,
    true
  );
  assert.equal(resultado.podeGravar, false);
  assert.equal(resultado.gravacaoExecutada, false);
  assert.equal(
    resultado.necessitaComparacaoNotas,
    true
  );

  console.log(
    "APROVADO: colaborador e filial conciliados."
  );
  console.log(
    "APROVADO: categoria historica prevalece sobre atual."
  );

  assert.throws(() =>
    conciliarArquivoConfirmacaoNotas(
      arquivo({ segmento: "Sucro" }),
      catalogos()
    )
  );

  console.log(
    "APROVADO: segmento historico divergente bloqueado."
  );

  assert.throws(() =>
    conciliarArquivoConfirmacaoNotas(
      arquivo(),
      catalogos({ participa: false })
    )
  );

  console.log(
    "APROVADO: nao participante bloqueado."
  );

  assert.throws(() =>
    conciliarArquivoConfirmacaoNotas(
      arquivo(),
      catalogos({ historicos: [] })
    )
  );

  console.log(
    "APROVADO: historico ausente bloqueado."
  );

  assert.throws(() =>
    conciliarArquivoConfirmacaoNotas(
      arquivo(),
      catalogos({ paginasCompletas: false })
    )
  );

  console.log(
    "APROVADO: catalogo incompleto bloqueado."
  );

  const outro = arquivo();
  outro.registros[0].matricula = "9999";

  assert.throws(() =>
    conciliarArquivoConfirmacaoNotas(
      outro,
      catalogos()
    )
  );

  console.log(
    "APROVADO: matricula desconhecida bloqueada."
  );

  const fora = catalogos();
  fora.filiaisAutorizadas = [
    "77000000-0000-4000-8000-000000000099",
  ];

  assert.throws(() =>
    conciliarArquivoConfirmacaoNotas(
      arquivo(),
      fora
    )
  );

  console.log(
    "APROVADO: filial fora do escopo bloqueada."
  );

  const lote = arquivo();
  lote.total = 2;
  lote.registros.push({
    ...lote.registros[0],
    linha: 4,
    matricula: "9999",
  });

  assert.throws(() =>
    conciliarArquivoConfirmacaoNotas(
      lote,
      catalogos()
    )
  );

  console.log(
    "APROVADO: uma divergencia bloqueia lote inteiro."
  );

  console.log(
    "NENHUMA CONSULTA RPC OU GRAVACAO EXECUTADA."
  );
}

executar();
