const assert=require("node:assert/strict"),fs=require("node:fs");
const gate=fs.readFileSync("docs/homologacao/gate-liberacao-etapa-17.md","utf8");
const obrigatorios=[
 "NÃO LIBERADO PARA MERGE OU PRODUÇÃO","PR #108","#43448777792",
 "SECURITY DEFINER","Supabase Cloud","GitHub Pages","data de admissão",
 "advertências","acidentes","3107","rollback","RLS","main",
 "ausência de penalização","autorização explícita"
];
for(const item of obrigatorios)assert.ok(gate.includes(item),"Gate sem item obrigatório: "+item);
assert.match(gate,/^- \[ \] \*\*RH:/m);
assert.match(gate,/^- \[ \] \*\*Segurança:/m);
assert.match(gate,/^- \[ \] \*\*SQL\/RLS:/m);
assert.match(gate,/^- \[ \] \*\*Deploy:/m);
assert.ok(!/^- \[x\]/mi.test(gate),"Gate não pode marcar pendências como concluídas automaticamente");
assert.ok(!/\b(?:GATE LIBERADO|APROVADO PARA PRODUÇÃO|MERGE AUTORIZADO)\b/i.test(gate),
 "Gate não pode declarar autorização de produção");
const next=fs.readFileSync("next.config.ts","utf8");
assert.match(next,/output:\s*"export"/);
const rotaRanking=fs.readFileSync(
 "src/app/api/ranking-efetivo/route.ts","utf8"
);

assert.match(
 rotaRanking,
 /export const runtime\s*=\s*"nodejs"/
);

assert.match(
 rotaRanking,
 /export\s*\{\s*GET\s*\}\s*from\s*"@\/server\/api-ranking-efetivo"/
);

assert.doesNotMatch(
 rotaRanking,
 /\b(?:POST|PUT|PATCH|DELETE)\b/
);

const apiRanking=fs.readFileSync(
 "src/server/api-ranking-efetivo.ts","utf8"
);

for(const flag of [
 "EXCELENCIA_AUTH_GUARD_ENABLED",
 "EXCELENCIA_RANKING_PREVIA_ENABLED",
 "EXCELENCIA_INDICADORES_ENABLED",
 "EXCELENCIA_RANKING_EXPORTACAO_ENABLED"
]){
 assert.ok(apiRanking.includes(flag));
}

assert.match(apiRanking,/no-store/);

assert.equal(
 fs.existsSync("src/app/ranking-efetivo-live/page.tsx"),
 false
);

assert.equal(
 fs.existsSync("src/app/api/ci-login/route.ts"),
 false
);
assert.equal(fs.existsSync("src/app/api/ajustes-notas/route.ts"),false);
console.log("✓ Gate de liberação permanece bloqueado e isolado");
