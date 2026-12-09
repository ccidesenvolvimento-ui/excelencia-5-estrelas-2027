"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const raiz = path.resolve(__dirname, "..");

const ler = nome => fs.readFileSync(
  path.join(raiz, nome),
  "utf8"
);

const form = ler(
  "src/app/rh0034/ClassificacaoRh0034.tsx"
);

const painel = ler(
  "src/app/rh0034/ConciliacaoClassificacaoRh0034.tsx"
);

const pagina = ler(
  "src/app/rh0034/page.tsx"
);

const proxy = ler("src/proxy.ts");

let total = 0;

function teste(nome, executar) {

  executar();

  total++;

  console.log(`APROVADO [${total}]: ${nome}`);

}

for (const nome of [
  "confirmar",
  "conciliar",
  "encerrar"
]) {

  const rota = ler(
    `src/app/api/rh0034/classificar/${nome}/route.ts`
  );

  teste(`${nome}: autenticacao e origem`, () => {

    assert.match(
      rota,
      /origemPilotoValida\(request\)/
    );

    assert.match(
      rota,
      /obterContextoAuthPilotoServidor/
    );

  });

  teste(`${nome}: assinatura apos reautorizacao`, () => {

    const auth = rota.indexOf(
      "const atualizado ="
    );

    const vinculo = rota.indexOf(
      "await validarVinculoClassificacaoHttp"
    );

    assert.ok(auth >= 0);
    assert.ok(vinculo > auth);

    assert.match(
      rota,
      /contexto: atualizado/
    );

  });

  teste(`${nome}: gate adicional obrigatorio`, () => {

    assert.match(
      rota,
      /CLASSIFICACAO_INTEGRACAO_HOMOLOGADA\s*=== "true"/
    );

  });

  teste(`${nome}: comprovante removido antes do gateway`, () => {

    assert.match(
      rota,
      /entrada = vinculo\.entrada/
    );

  });

}

teste("UUID nao gerado pelo navegador", () => {

  assert.doesNotMatch(
    form,
    /crypto\.randomUUID/
  );

  assert.match(
    form,
    /operacaoId: comprovante\.operacaoId/
  );

});

teste("Comprovante enviado na confirmacao", () => {

  assert.match(
    form,
    /comprovante: comprovante\.comprovante/
  );

});

teste("Comprovante expirado impede confirmacao", () => {

  assert.match(
    form,
    /comprovante\.expiraEm <= Date\.now\(\)/
  );

});

teste("Comprovante preservado antes do fetch", () => {

  assert.ok(
    form.indexOf(
      "guardarReferenciaClassificacao(\n"
    ) <
    form.indexOf(
      '"/api/rh0034/classificar/confirmar"'
    )
  );

});

teste("Edicao invalida comprovante anterior", () => {

  assert.match(
    form,
    /setRevisado\(false\);\s*setComprovante\(null\);/
  );

});

teste("Referencia inclui comprovante", () => {

  assert.match(
    painel,
    /comprovante: string/
  );

  assert.match(
    painel,
    /Object\.keys\(referencia\)\.length !== 3/
  );

});

teste("Referencia recuperada inclui assinatura", () => {

  assert.match(
    painel,
    /comprovante: referencia\.comprovante/
  );

});

teste("Encerramento exige acao explicita", () => {

  assert.match(
    painel,
    /window\.confirm/
  );

  assert.match(
    painel,
    /onClick=\{\(\) => void conciliar\(true\)\}/
  );

});

teste("Encerramento exige COMMIT comprovado", () => {

  assert.match(
    painel,
    /resultado\.transacaoComprovada === true/
  );

  assert.match(
    painel,
    /resultado\.encerramentoRegistrado === true/
  );

});

teste("Encerramento sem confirmacao nao autoriza reenvio", () => {

  assert.match(
    painel,
    /Uma nova classificação exige nova revisão/
  );

});

teste("Proxy exige flag de encerramento", () => {

  assert.match(
    proxy,
    /caminho === "\/api\/rh0034\/classificar\/encerrar"\s*&&\s*process\.env\.EXCELENCIA_RH0034_CLASSIFICACAO_ENCERRAMENTO_LAB === "true"/
  );

});

teste("Pagina bloqueada ate homologacao", () => {

  assert.match(
    pagina,
    /CLASSIFICACAO_INTEGRACAO_HOMOLOGADA === "true"/
  );

});

assert.equal(total, 24);

console.log(
  `TOTAL DE TESTES DE INTEGRACAO: ${total}`
);

console.log(
  "SEM CONEXAO REAL COM AUTH OU POSTGRESQL."
);
