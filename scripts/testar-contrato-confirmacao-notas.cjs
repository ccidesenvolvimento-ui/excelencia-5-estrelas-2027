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

// A rota candidata deve bloquear qualquer
// confirmacao fora do CI descartavel.

assert.match(
  confirmar,
  /export async function POST\(request: NextRequest\)/
);

assert.match(
  confirmar,
  /if \(!confirmacaoCiHabilitada\(\)\)/
);

assert.match(confirmar, /podeConfirmar:\s*false/);
assert.match(confirmar, /gravacaoExecutada:\s*false/);

assert(
  confirmar.indexOf(
    "if (!confirmacaoCiHabilitada())"
  ) < confirmar.indexOf(
    "await verificarUsuarioSupabase()"
  )
);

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

assert.match(
  confirmar,
  /await confirmarNotasServidor\(/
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
  "APROVADO: confirmacao HTTP restrita ao CI."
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
