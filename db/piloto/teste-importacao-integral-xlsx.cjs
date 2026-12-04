"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const dns = require("node:dns");
const { isIPv4 } = require("node:net");
const { createHash } = require("node:crypto");
const ExcelJS = require("exceljs");

const {
  criarVinculoPreparacaoNotas,
} = require("./scripts/importacoes/vincular-preparacao-notas.cjs");

const {
  persistirPreparacaoPiloto,
  confirmarNotasPiloto,
} = require("./scripts/importacoes/gateway-postgresql-notas-piloto.cjs");

const lab = process.env.EXCELENCIA_LAB_PATH;
const ip = process.env.EXCELENCIA_LAB_IP;
const host = "postgres.piloto.example";

assert(isIPv4(ip));

const lookupOriginal = dns.lookup.bind(dns);

dns.lookup = function(nome, opcoes, callback) {

  if (typeof opcoes === "function") {
    callback = opcoes;
    opcoes = {};
  }

  if (nome !== host) {
    return lookupOriginal(nome, opcoes, callback);
  }

  if (opcoes?.all) {
    return callback(null, [{ address: ip, family: 4 }]);
  }

  return callback(null, ip, 4);
};

function senha(nome) {
  const valor = fs.readFileSync(
    path.join(lab, "segredos", nome + ".password"),
    "utf8"
  ).trim();

  assert(/^[a-f0-9]{64}$/.test(valor));

  return valor;
}

const env = Object.freeze({
  EXCELENCIA_NOTAS_AMBIENTE: "piloto",
  EXCELENCIA_NOTAS_PILOTO_ENABLED: "true",
  EXCELENCIA_AUTH_GUARD_ENABLED: "true",
  EXCELENCIA_IMPORTACOES_NOTAS_PREPARACAO_ENABLED: "true",
  EXCELENCIA_IMPORTACOES_NOTAS_CONFIRMACAO_ENABLED: "true",
  EXCELENCIA_PILOTO_PG_HOST: host,
  EXCELENCIA_PILOTO_PG_PORT: "5432",
  EXCELENCIA_PILOTO_PG_DATABASE: "excelencia5_piloto",
  EXCELENCIA_PILOTO_PG_PREPARADOR_PASSWORD: senha("preparador"),
  EXCELENCIA_PILOTO_PG_CONFIRMADOR_PASSWORD: senha("confirmador"),
});

const USUARIO = "85000000-0000-4000-8000-000000000001";
const OUTRO_USUARIO = "85000000-0000-4000-8000-000000000002";
const COLABORADOR = "85000000-0000-4000-8000-000000000021";
const FILIAL = "85000000-0000-4000-8000-000000000011";


const { executarLeituraPiloto } = require(
  "./scripts/importacoes/transacao-leitura-piloto.cjs"
);

const { consultarConfirmacaoPiloto } = require(
  "./scripts/importacoes/consultar-confirmacao-piloto.cjs"
);

const { orquestrarPreparacaoConfirmacaoNotas } = require(
  "./scripts/importacoes/orquestrar-preparacao-confirmacao-notas.cjs"
);

const ambiente = Object.freeze({
  ...env,
  EXCELENCIA_PILOTO_PG_IP: ip,
  EXCELENCIA_PILOTO_PG_LEITOR_PASSWORD: senha("leitor"),
  EXCELENCIA_PILOTO_PG_CA: fs.readFileSync(
    path.join(lab, "ca/ca.crt"), "utf8"
  ),
});

const arquivoNome = "produtividade-integral-fevereiro.xlsx";
const tipo = "produtividade";

const chave = Buffer.from(
  fs.readFileSync(
    path.join(lab, "segredos/notas-hmac.key"), "utf8"
  ).trim(),
  "hex"
);

assert.equal(chave.length, 32);

async function reconstruir(buffer, usuarioId = USUARIO) {

  return executarLeituraPiloto({
    env: ambiente,
    usuarioId,

    async executar(cliente) {

      const perfil = await cliente.from("perfis")
        .select("usuario_id,ativo")
        .eq("usuario_id", usuarioId)
        .eq("ativo", true)
        .maybeSingle();

      assert.equal(perfil.data?.usuario_id, usuarioId);

      const filiais = await cliente.from("filiais_usuario")
        .select("filial_id")
        .eq("usuario_id", usuarioId);

      assert(filiais.data.length > 0);

      const autorizado = await cliente.rpc(
        "pode_importar_tipo", { p_tipo: tipo }
      );

      assert.equal(autorizado.data, true);

      return orquestrarPreparacaoConfirmacaoNotas({
        cliente,
        filiaisAutorizadas: filiais.data.map(f => f.filial_id),
        tipo,
        buffer,
        arquivoNome,
        contentType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
    },
  });
}

async function executar() {

  const livro = new ExcelJS.Workbook();
  const aba = livro.addWorksheet("Modelo");

  aba.addRow(["PRODUTIVIDADE"]);

  aba.addRow([
    "MÊS|DATA", "SEGMENTO", "FILIAL",
    "NOME", "MATRÍCULA", "NOTA",
  ]);

  aba.addRow([
    "02/2027", "Florestal", "CI50",
    "Motorista ficticio A", "CI50A", 92,
  ]);

  const buffer = Buffer.from(await livro.xlsx.writeBuffer());

  const lote = await reconstruir(buffer);

  assert.equal(lote.quantidade, 1);
  assert.equal(lote.registros[0].nota, 92);
  assert.equal(lote.registros[0].competencia, "2027-02-01");
  assert.equal(lote.registros[0].colaboradorId, COLABORADOR);
  assert.equal(lote.gravacaoExecutada, false);

  console.log("APROVADO: preparacao reconstruida do XLSX.");

  const vinculo = criarVinculoPreparacaoNotas({
    usuarioId: USUARIO,
    buffer,
    lote,
    chave,
  });

  const preparacao = await persistirPreparacaoPiloto({
    env: ambiente,
    usuarioId: USUARIO,
    vinculo,
    chave,
  });

  assert.equal(preparacao.persistenciaConfirmada, true);
  assert.equal(preparacao.gravacaoExecutada, false);

  console.log("APROVADO: preparacao persistida.");

  const consulta = {
    env: ambiente,
    usuarioId: USUARIO,
    preparacaoId: preparacao.identificador,
  };

  const pendente = await consultarConfirmacaoPiloto(consulta);

  assert.equal(pendente.estado, "pendente");
  assert.equal(pendente.resultadoDefinitivo, false);
  assert.equal(pendente.permiteReenvio, false);

  console.log("APROVADO: estado pendente recuperado do banco.");

  const reconstruido = await reconstruir(Buffer.from(buffer));

  assert.deepEqual(reconstruido.registros, lote.registros);
  assert.equal(reconstruido.sha256, lote.sha256);

  console.log("APROVADO: lote reconstruido no reenvio.");

  const confirmacao = await confirmarNotasPiloto({
    ...consulta,
    buffer,
    lote: reconstruido,
    chave,
  });

  assert.equal(confirmacao.inseridos, 1);
  assert.equal(confirmacao.gravacaoExecutada, true);
  assert.equal(confirmacao.preparacaoConsumida, true);

  console.log("APROVADO: importacao integral confirmada.");

  const recibo = await consultarConfirmacaoPiloto(consulta);

  assert.equal(recibo.estado, "confirmada");
  assert.equal(recibo.importacaoId, confirmacao.importacaoId);
  assert.equal(recibo.inseridos, 1);
  assert.equal(recibo.resultadoDefinitivo, true);

  console.log("APROVADO: recibo recuperado.");

  await assert.rejects(
    confirmarNotasPiloto({
      ...consulta,
      buffer,
      lote: reconstruido,
      chave,
    }),
    { code: "42501" }
  );

  console.log("APROVADO: replay transacional bloqueado.");

  await executarLeituraPiloto({
    env: ambiente,
    usuarioId: USUARIO,

    async executar(cliente) {

      const r = await cliente.from("notas_mensais")
        .select("competencia,nota,estrela")
        .eq("colaborador_id", COLABORADOR);

      assert.deepEqual(
        r.data.map(n => Number(n.nota)).sort((a,b) => a-b),
        [88, 92]
      );

      assert(r.data.some(n =>
        n.competencia === "2027-02-01" &&
        Number(n.nota) === 92 &&
        n.estrela === "produtividade"
      ));
    },
  });

  console.log("APROVADO: nova nota consultada pelo leitor.");

  await assert.rejects(
    reconstruir(buffer),
    /.+/
  );

  console.log("APROVADO: lote ja importado rejeitado.");

  console.log("IMPORTACAO INTEGRAL XLSX APROVADA.");
}

executar().catch(erro => {
  console.error(
    "FALHA NO FLUXO INTEGRAL:",
    erro.code || "",
    erro.message
  );
  process.exitCode = 1;
});
