"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");

const ler = caminho => fs.readFileSync(caminho, "utf8");

const sql = ler(
  "supabase/migrations/20261202000200_confirmacao_notas_pilares.sql"
);

const confirmar = ler(
  "src/app/api/importacoes/notas/confirmar/route.ts"
);

const preparar = ler(
  "src/app/api/importacoes/notas/preparar/route.ts"
);

const vincular = ler(
  "scripts/importacoes/vincular-preparacao-notas.cjs"
);

// A RPC nao deve ser publicada para usuarios comuns.
assert.match(
  sql,
  /CREATE FUNCTION public\.confirmar_importacao_notas_pilares\s*\(/
);

assert.match(sql, /SECURITY DEFINER/);
assert.match(sql, /SET search_path\s*=\s*''/);

assert.match(
  sql,
  /REVOKE ALL ON FUNCTION\s+public\.confirmar_importacao_notas_pilares\s*\(\s*text\s*,\s*jsonb\s*,\s*text\s*,\s*text\s*\)\s*FROM PUBLIC,\s*anon,\s*authenticated\s*;/i
);

assert.doesNotMatch(sql, /\bGRANT\s+EXECUTE\b/i);

console.log("APROVADO: RPC sem GRANT de execucao.");

// A rota deve bloquear confirmacoes fora dos
// ambientes CI e piloto devidamente autorizados.

assert.match(
  confirmar,
  /export async function POST\(request: NextRequest\)/
);

assert.match(
  confirmar,
  /if \(!confirmacaoHabilitada\)/
);

assert.match(confirmar, /podeConfirmar:\s*false/);
assert.match(confirmar, /gravacaoExecutada:\s*false/);

const inicioPost = confirmar.indexOf(
  "export async function POST("
);

assert(inicioPost >= 0);

const corpoPost = confirmar.slice(inicioPost);

const posicaoBloqueio = corpoPost.indexOf(
  "if (!confirmacaoHabilitada)"
);

assert(posicaoBloqueio >= 0);

assert.match(
  corpoPost,
  /const confirmacaoHabilitada = piloto\s*\?\s*\(\s*requisicaoNotasPilotoAutorizada\(request\)\s*&&\s*process\.env\.EXCELENCIA_NOTAS_HTTP_CONFIRMACAO_PILOTO_ENABLED === "true"\s*&&\s*importacaoPilotoConfigurada\("confirmacao"\)\s*\)\s*:\s*confirmacaoCiHabilitada\(\);/
);

assert.match(
  corpoPost,
  /if \(!confirmacaoHabilitada\) \{[\s\S]*?podeConfirmar:\s*false,[\s\S]*?gravacaoExecutada:\s*false,[\s\S]*?\}, 403\);/
);

for (const marcador of [
  "request.nextUrl.searchParams",
  "await identidadeImportacaoNotas(request)",
  "await obterContextoCorporativo()",
  "await orquestrarPreparacaoConfirmacaoNotas("
]) {

  const posicao = corpoPost.indexOf(marcador);

  assert(posicao >= 0, marcador);

  assert(posicaoBloqueio < posicao, marcador);

}

assert.match(
  confirmar,
  /await obterContextoCorporativo\(\)/
);

assert.match(
  confirmar,
  /\.rpc\(\s*"pode_importar_tipo"/
);

assert.match(
  confirmar,
  /await orquestrarPreparacaoConfirmacaoNotas\(/
);

// A rota seleciona exclusivamente o gateway
// correspondente ao ambiente identificado.

assert.match(
  confirmar,
  /const confirmar = piloto\s*\?\s*confirmarNotasPilotoServidor\s*:\s*confirmarNotasServidor;/
);

assert.match(
  confirmar,
  /const confirmacao =\s*await confirmar\(\{\s*preparacaoId,\s*usuarioId: usuario\.id,\s*buffer,\s*lote: resultado,\s*chave,\s*\}\);/
);

// A autorizacao atual deve ser revalidada
// antes de selecionar e executar o gateway.

const revalidacao = corpoPost.indexOf(
  "await obterContextoAuthPilotoServidor("
);

const selecaoGateway = corpoPost.indexOf(
  "const confirmar = piloto"
);

const executarGateway = corpoPost.indexOf(
  "await confirmar({"
);

assert(revalidacao >= 0);
assert(selecaoGateway >= 0);
assert(executarGateway >= 0);

assert(posicaoBloqueio < revalidacao);
assert(revalidacao < selecaoGateway);
assert(selecaoGateway < executarGateway);

const trechoRevalidacao = corpoPost.slice(
  revalidacao,
  selecaoGateway
);

assert.match(
  trechoRevalidacao,
  /contextoAtual\.usuarioId !== usuario\.id/
);

assert.match(
  trechoRevalidacao,
  /!contextoAtual\.permissoes\.includes\(\s*"Importações:Visualizar"\s*\)/
);

assert.match(
  trechoRevalidacao,
  /!contextoAtual\.permissoes\.includes\(\s*"importar:" \+ tipo\s*\)/
);

assert.match(
  trechoRevalidacao,
  /!contextoAtual\.filiais\.includes\(\s*registro\.filialId\s*\)/
);

assert.match(
  trechoRevalidacao,
  /gravacaoExecutada: false,[\s\S]*?\}, 403\);/
);

console.log(
  "APROVADO: selecao exclusiva dos gateways CI e piloto."
);

console.log(
  "APROVADO: sessao, permissoes e filiais revalidadas."
);

assert.match(
  confirmar,
  /await obterContextoAuthPilotoServidor\(/
);

assert.match(
  confirmar,
  /await consultarConfirmacaoPilotoServidor\(/
);

assert.doesNotMatch(
  confirmar,
  /confirmar_importacao_notas_pilares/
);

assert.doesNotMatch(
  confirmar,
  /request\.json\(\)|request\.formData\(\)/
);

console.log(
  "APROVADO: confirmacao HTTP restrita ao CI e piloto autorizado."
);

console.log(
  "APROVADO: autorizacao e reconstrucao preservadas."
);

// A preparacao nao pode autorizar gravacao.
assert.match(preparar, /podeConfirmar:\s*false/);
assert.match(preparar, /gravacaoExecutada:\s*false/);
assert.match(
  preparar,
  /coberturaGlobalVerificada:\s*false/
);
assert.match(
  preparar,
  /necessitaRevalidacaoTransacional:\s*true/
);

console.log("APROVADO: preparacao somente leitura.");

// HMAC garante integridade, nao autorizacao de escrita.
assert.match(vincular, /createHmac\("sha256"/);
assert.match(vincular, /timingSafeEqual/);
assert.match(vincular, /podeGravar:\s*false/);
assert.match(vincular, /gravacaoExecutada:\s*false/);
assert.match(
  vincular,
  /necessitaRevalidacaoTransacional:\s*true/
);

console.log("APROVADO: vinculo HMAC preservado.");

console.log("CONTRATO DE SEGURANCA APROVADO.");
console.log("NENHUMA GRAVACAO EXECUTADA.");
