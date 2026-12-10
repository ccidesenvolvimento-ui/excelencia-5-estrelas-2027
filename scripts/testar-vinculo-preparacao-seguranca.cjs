"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const {

  VALIDADE_MS,

  criarPreparacaoSeguranca,

  validarPreparacaoSeguranca

} = require(
  "./importacoes/vincular-preparacao-seguranca.cjs"
);

const diretorio = process.argv[2];

assert(diretorio);

const lotes = JSON.parse(

  fs.readFileSync(

    path.join(
      diretorio,
      "lotes-conciliados.json"
    ),

    "utf8"

  )

);

const chave = crypto.randomBytes(32);

const usuarioId =
  "85000000-0000-4000-8000-000000000001";

const agora = Date.now();

let total = 0;

function teste(nome, executar) {

  executar();

  total++;

  console.log("APROVADO:", nome);

}

for (const lote of lotes) {

  const buffer = fs.readFileSync(

    path.join(
      diretorio,
      lote.arquivoNome
    )

  );

  const base = {

    usuarioId,
    chave,
    buffer,
    lote,
    agora

  };

  const preparacao =
    criarPreparacaoSeguranca(base);

  function validar(alteracoes = {}) {

    return validarPreparacaoSeguranca({

      ...base,

      preparacao,

      ...alteracoes

    });

  }

  teste(

    lote.tipo + ": vinculo autentico",

    () => {

      const r = validar();

      assert.equal(
        r.integridadeLocalVerificada,
        true
      );

      assert.equal(
        r.podeGravar,
        false
      );

      assert.equal(
        r.necessitaPersistencia,
        true
      );

    }

  );

  teste(

    lote.tipo + ": identificador exclusivo",

    () => {

      assert.notEqual(

        preparacao.identificador,

        criarPreparacaoSeguranca(
          base
        ).identificador

      );

    }

  );

  teste(

    lote.tipo + ": validade de 15 minutos",

    () => {

      assert.equal(

        preparacao.expiraEm -
          preparacao.emitidoEm,

        VALIDADE_MS

      );

      validar({

        agora:
          preparacao.expiraEm - 1

      });

    }

  );

  teste(

    lote.tipo + ": expiracao exata bloqueada",

    () => assert.throws(

      () => validar({

        agora:
          preparacao.expiraEm

      }),

      /expirada/

    )

  );

  teste(

    lote.tipo + ": emissao futura bloqueada",

    () => assert.throws(

      () => validar({

        agora: agora - 1

      }),

      /temporalmente/

    )

  );

  teste(

    lote.tipo + ": outro usuario bloqueado",

    () => assert.throws(

      () => validar({

        usuarioId:
          "85000000-0000-4000-8000-000000000002"

      })

    )

  );

  teste(

    lote.tipo + ": outra chave bloqueada",

    () => assert.throws(

      () => validar({

        chave:
          crypto.randomBytes(32)

      }),

      /Integridade/

    )

  );

  teste(

    lote.tipo + ": arquivo alterado bloqueado",

    () => assert.throws(

      () => validar({

        buffer: Buffer.concat([

          buffer,

          Buffer.from("alterado")

        ])

      }),

      /Arquivo original/

    )

  );

  teste(

    lote.tipo + ": nome alterado bloqueado",

    () => assert.throws(

      () => validar({

        lote: {

          ...lote,

          arquivoNome:
            "arquivo-alterado.xlsx"

        }

      }),

      /divergente/

    )

  );

  teste(

    lote.tipo + ": empresa alterada bloqueada",

    () => assert.throws(

      () => validar({

        lote: {

          ...lote,

          empresaId:
            "85000000-0000-4000-8000-000000000099"

        }

      })

    )

  );

  teste(

    lote.tipo + ": filial alterada bloqueada",

    () => assert.throws(

      () => validar({

        lote: {

          ...lote,

          filialId:
            "85000000-0000-4000-8000-000000000098"

        }

      })

    )

  );

  teste(

    lote.tipo + ": competencia alterada bloqueada",

    () => assert.throws(

      () => validar({

        lote: {

          ...lote,

          competencia:
            "2027-02-01"

        }

      })

    )

  );

  teste(

    lote.tipo + ": populacao alterada bloqueada",

    () => assert.throws(

      () => validar({

        lote: {

          ...lote,

          participantes:
            lote.participantes.slice(1)

        }

      })

    )

  );

  teste(

    lote.tipo + ": assinatura adulterada bloqueada",

    () => assert.throws(

      () => validar({

        preparacao: {

          ...preparacao,

          assinatura:
            (
              preparacao.assinatura[0] === "a"
                ? "b"
                : "a"
            ) +
            preparacao.assinatura.slice(1)

        }

      }),

      /Integridade/

    )

  );

  teste(

    lote.tipo + ": prazo adulterado bloqueado",

    () => assert.throws(

      () => validar({

        preparacao: {

          ...preparacao,

          expiraEm:
            preparacao.expiraEm + 60000

        }

      }),

      /Integridade/

    )

  );

  teste(

    lote.tipo + ": comprovante sem ocorrencias",

    () => {

      assert.equal(
        Object.hasOwn(
          preparacao,
          "registros"
        ),
        false
      );

      assert.equal(
        Object.hasOwn(
          preparacao,
          "participantes"
        ),
        false
      );

    }

  );

  teste(

    lote.tipo + ": preparacao nao autoriza gravacao",

    () => assert.throws(

      () => validar({

        lote: {

          ...lote,

          podeGravar: true

        }

      })

    )

  );

}

const advertencias = lotes.find(
  l => l.tipo === "advertencias"
);

assert(advertencias);

const buffer = fs.readFileSync(

  path.join(
    diretorio,
    advertencias.arquivoNome
  )

);

const base = {

  usuarioId,

  chave,

  agora,

  buffer,

  lote: advertencias

};

const preparacao =
  criarPreparacaoSeguranca(base);

teste(

  "Descricao da ocorrencia adulterada bloqueada",

  () => assert.throws(

    () => validarPreparacaoSeguranca({

      ...base,

      preparacao,

      lote: {

        ...advertencias,

        registros: advertencias.registros.map(

          r => ({

            ...r,

            descricao:
              "Descricao modificada"

          })

        )

      }

    }),

    /divergente/

  )

);

teste(

  "Chave curta bloqueada",

  () => assert.throws(

    () => criarPreparacaoSeguranca({

      ...base,

      chave: Buffer.alloc(16)

    }),

    /Chave/

  )

);

assert.equal(total, 36);

console.log();

console.log("36/36 testes aprovados");

console.log(
  "=== VINCULO DE SEGURANCA HOMOLOGADO ==="
);
