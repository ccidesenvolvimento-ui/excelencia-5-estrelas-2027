"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const ler = caminho =>
  fs.readFileSync(caminho, "utf8");

const codigo = ler(
  "src/app/api/importacoes/notas/confirmar/route.ts"
);

const servidor = ler(
  "src/lib/supabase/confirmacao-notas-servidor.ts"
);

const gateway = ler(
  "scripts/importacoes/gateway-postgresql-confirmacao.cjs"
);

// A verificacao de ambiente deve ocorrer antes
// de qualquer autenticacao ou processamento.

assert.match(
  codigo,
  /export async function POST\(request: NextRequest\)/
);

assert.match(
  codigo,
  /if \(!confirmacaoHabilitada\) \{[\s\S]*?gravacaoExecutada: false,[\s\S]*?\}, 403\);/
);

// Validar os requisitos dos dois ambientes.
assert.match(
  codigo,
  /const piloto = ambienteAuthPilotoSelecionado\(\);/
);

assert.match(
  codigo,
  /const confirmacaoHabilitada = piloto\s*\?\s*\(\s*requisicaoNotasPilotoAutorizada\(request\)\s*&&\s*process\.env\.EXCELENCIA_NOTAS_HTTP_CONFIRMACAO_PILOTO_ENABLED === "true"\s*&&\s*importacaoPilotoConfigurada\("confirmacao"\)\s*\)\s*:\s*confirmacaoCiHabilitada\(\);/
);

// Nao aceitar indexOf igual a -1.
const inicioPost = codigo.indexOf(
  "export async function POST("
);

assert(inicioPost >= 0);

const corpoPost = codigo.slice(inicioPost);

const posicaoBloqueio = corpoPost.indexOf(
  "if (!confirmacaoHabilitada)"
);

assert(posicaoBloqueio >= 0);

for (const marcador of [
  "request.nextUrl.searchParams",
  "await identidadeImportacaoNotas(request)",
  "await obterContextoCorporativo()",
  "await lerLimitado(request)",
  "await orquestrarPreparacaoConfirmacaoNotas("
]) {

  const posicao = corpoPost.indexOf(marcador);

  assert(
    posicao >= 0,
    `Marcador ausente: ${marcador}`
  );

  assert(
    posicaoBloqueio < posicao,
    `Processamento anterior ao bloqueio: ${marcador}`
  );

}

// Executar isoladamente a expressao real da rota.
// As dependencias sao simuladas, sem rede ou banco.

const expressao = corpoPost.match(
  /const confirmacaoHabilitada = ([\s\S]*?);/
);

assert(expressao);

let totalCenarios = 0;

for (const piloto of [false, true]) {
  for (const autorizado of [false, true]) {
    for (const flag of [undefined, "", "false", "true"]) {
      for (const configurado of [false, true]) {
        for (const ci of [false, true]) {

          let chamadasCi = 0;
          let chamadasPiloto = 0;

          const resultado = vm.runInNewContext(
            `(${expressao[1]})`,
            {
              piloto,
              request: {},
              process: {
                env: {
                  EXCELENCIA_NOTAS_HTTP_CONFIRMACAO_PILOTO_ENABLED:
                    flag
                }
              },
              requisicaoNotasPilotoAutorizada: () => {
                chamadasPiloto++;
                return autorizado;
              },
              importacaoPilotoConfigurada: finalidade => {
                assert.equal(finalidade, "confirmacao");
                return configurado;
              },
              confirmacaoCiHabilitada: () => {
                chamadasCi++;
                return ci;
              }
            },
            { timeout: 1000 }
          );

          const esperado = piloto
            ? autorizado && flag === "true" && configurado
            : ci;

          assert.equal(resultado, esperado);

          assert.equal(chamadasCi, piloto ? 0 : 1);

          assert.equal(chamadasPiloto, piloto ? 1 : 0);

          totalCenarios++;

        }
      }
    }
  }
}

assert.equal(totalCenarios, 64);

console.log(
  "APROVADO: 64 combinacoes de ambiente e autorizacao."
);

console.log(
  "APROVADO: piloto bloqueado sem qualquer requisito."
);

console.log(
  "APROVADO: piloto nao utiliza autorizacao alternativa CI."
);

assert.match(codigo, /podeConfirmar: false/);

assert.match(
  codigo,
  /Cache-Control": "no-store"/
);

assert.match(
  codigo,
  /X-Content-Type-Options": "nosniff"/
);

assert.doesNotMatch(
  codigo,
  /confirmar_importacao_notas_pilares/
);

assert.doesNotMatch(
  codigo,
  /service_role|SERVICE_ROLE_KEY/
);

assert.doesNotMatch(
  codigo,
  /request\.json\(\)|request\.formData\(\)/
);

assert.match(
  servidor,
  /import "server-only"/
);

assert.match(
  servidor,
  /if \(!confirmacaoCiHabilitada\(\)\)/
);

assert.match(
  servidor,
  /user: "excelencia_confirmador_gateway_ci"/
);

assert.match(
  servidor,
  /confirmarPreparacaoPostgresql/
);

assert.doesNotMatch(
  servidor,
  /confirmar_importacao_notas_pilares/
);

assert.match(
  gateway,
  /SET LOCAL ROLE excelencia_notas_confirmador_ci/
);

assert.match(
  gateway,
  /excelencia_notas_privado_ci\.confirmar_preparacao_notas_interna/
);

assert.doesNotMatch(
  gateway,
  /public\.confirmar_importacao_notas_pilares/
);

// Executa isoladamente a funcao pura de ambiente.
// Nenhum cliente, pool ou banco e inicializado.

const trecho = servidor.match(
  /export function confirmacaoCiHabilitada\(\): boolean \{([\s\S]*?)\n\}/
);

assert(trecho);

function habilitada(env) {
  return vm.runInNewContext(
    `(function () {${trecho[1]}})()`,
    { process: { env: { ...env } } },
    { timeout: 1000 }
  );
}

const ambienteCI = {
  GITHUB_ACTIONS: "true",
  CI: "true",
  GITHUB_RUN_ID: "teste-contrato",
  EXCELENCIA_NOTAS_TESTE_FICTICIO: "1",
  EXCELENCIA_AUTH_GUARD_ENABLED: "true",
  EXCELENCIA_IMPORTACOES_NOTAS_PREPARACAO_ENABLED: "true",
  EXCELENCIA_IMPORTACOES_NOTAS_CONFIRMACAO_ENABLED: "true",
  EXCELENCIA_NOTAS_PERSISTENCIA_CI: "true",
  EXCELENCIA_NOTAS_CONFIRMACAO_CI: "true",
};

// Ambiente vazio deve permanecer bloqueado.

assert.equal(habilitada({}), false);

// Uma flag isolada nao pode liberar a rota.

for (const [nome, valor] of Object.entries(ambienteCI)) {
  assert.equal(
    habilitada({ [nome]: valor }),
    false,
    `Flag isolada liberou confirmacao: ${nome}`
  );
}

// Somente o conjunto completo permite o teste.

assert.equal(
  habilitada(ambienteCI),
  true
);

// Cada requisito deve ser individualmente obrigatorio.

for (const nome of Object.keys(ambienteCI)) {
  const ambiente = { ...ambienteCI };

  delete ambiente[nome];

  assert.equal(
    habilitada(ambiente),
    false,
    `Requisito ausente aceito: ${nome}`
  );

  assert.equal(
    habilitada({
      ...ambienteCI,
      [nome]: "",
    }),
    false
  );
}

// Credenciais externas devem bloquear
// mesmo com todas as flags CI presentes.

for (const nome of [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_PROJECT_REF",
  "DATABASE_URL",
]) {
  assert.equal(
    habilitada({
      ...ambienteCI,
      [nome]: "valor-ficticio",
    }),
    false,
    `Configuracao externa aceita: ${nome}`
  );
}

console.log(
  "APROVADO: bloqueio anterior a sessao e upload."
);

console.log(
  "APROVADO: nenhuma flag isolada libera confirmacao."
);

console.log(
  "APROVADO: todos os requisitos CI obrigatorios."
);

console.log(
  "APROVADO: configuracoes externas bloqueadas."
);

console.log(
  "APROVADO: identidade PostgreSQL restrita."
);

console.log(
  "APROVADO: nenhuma chamada direta a RPC anterior."
);

console.log(
  "CONTRATO DE BLOQUEIO CI VALIDADO."
);

console.log(
  "NENHUMA CONEXAO OU GRAVACAO EXECUTADA."
);
