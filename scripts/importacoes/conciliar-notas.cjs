"use strict";

function normalizar(valor) {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

// Codigos numericos podem perder zeros no Excel.
// A equivalencia nao altera o identificador cadastrado.

function codigoEquivalente(a, b) {
  const x = String(a ?? "").trim();
  const y = String(b ?? "").trim();

  if (!x || !y) return false;

  if (x === y) return true;

  if (/^\d+$/.test(x) && /^\d+$/.test(y)) {
    return (
      x.replace(/^0+(?=\d)/, "") ===
      y.replace(/^0+(?=\d)/, "")
    );
  }

  return false;
}

// A pesquisa ocorre exclusivamente no catalogo autorizado.
// Todas as correspondencias sao consideradas para impedir
// que uma filial ambigua seja escolhida automaticamente.

function identificarFiliais(valor, filiais) {
  if (typeof valor !== "string" || !valor.trim()) {
    return [];
  }

  const entrada = valor.trim();

  // Codigo numerico acompanhado do nome cadastrado.
  const composto = entrada.match(
    /^(\d+)\s*[-–—]\s*(.+)$/
  );

  if (composto) {
    const [, codigo, nome] = composto;

    return filiais.filter(f =>
      codigoEquivalente(f.codigo, codigo) &&
      normalizar(f.nome) === normalizar(nome)
    );
  }

  // Codigo isolado ou nome completo cadastrado.
  return filiais.filter(f =>
    codigoEquivalente(f.codigo, entrada) ||
    (
      normalizar(entrada) !== "" &&
      normalizar(f.nome) === normalizar(entrada)
    )
  );
}

function conciliarNotas(
  registros,
  filiais,
  colaboradores,
  categorias,
  filiaisAutorizadas,
  opcoes = {}
) {
  if (
    !Array.isArray(registros) ||
    !Array.isArray(filiais) ||
    !Array.isArray(colaboradores) ||
    !Array.isArray(categorias) ||
    !Array.isArray(filiaisAutorizadas) ||
    filiaisAutorizadas.length === 0
  ) {
    throw new Error("Catalogos ou registros invalidos.");
  }

  const autorizadas = new Set(filiaisAutorizadas);

  if (autorizadas.size !== filiaisAutorizadas.length) {
    throw new Error("Escopo duplicado.");
  }

  const filiaisPorId = new Map();
  const categoriasPorId = new Map();
  const pessoasPorFilialMatricula = new Map();

  for (const filial of filiais) {
    if (
      !filial?.id ||
      !filial.empresa_id ||
      !autorizadas.has(filial.id) ||
      filiaisPorId.has(filial.id)
    ) {
      throw new Error("Catalogo de filiais inconsistente.");
    }

    filiaisPorId.set(filial.id, filial);
  }

  if (filiaisPorId.size !== autorizadas.size) {
    throw new Error("Catalogo de filiais incompleto.");
  }

  for (const categoria of categorias) {
    if (
      !Number.isInteger(categoria?.id) ||
      !categoria.nome ||
      categoriasPorId.has(categoria.id)
    ) {
      throw new Error("Catalogo de categorias inconsistente.");
    }
    categoriasPorId.set(categoria.id, categoria);
  }

  for (const pessoa of colaboradores) {
    if (
      !pessoa?.id ||
      !pessoa.filial_id ||
      !pessoa.matricula ||
      !pessoa.nome
    ) {
      throw new Error("Cadastro de colaborador incompleto.");
    }

    const filial = filiaisPorId.get(pessoa.filial_id);

    if (
      !filial ||
      pessoa.empresa_id !== filial.empresa_id
    ) {
      throw new Error("Colaborador fora do escopo.");
    }

    const chave = JSON.stringify([
      pessoa.filial_id,
      String(pessoa.matricula).trim(),
    ]);

    if (pessoasPorFilialMatricula.has(chave)) {
      throw new Error("Cadastro de colaboradores duplicado.");
    }

    pessoasPorFilialMatricula.set(chave, pessoa);
  }

  const conciliados = [];
  const erros = [];
  const vistos = new Set();

  for (const registro of registros) {
    const problemas = [];

    if (
      !registro ||
      !Number.isSafeInteger(registro.linha) ||
      typeof registro.filial !== "string" ||
      typeof registro.matricula !== "string" ||
      typeof registro.nome !== "string" ||
      typeof registro.segmento !== "string" ||
      typeof registro.competencia !== "string" ||
      !/^2027-(0[1-9]|1[0-2])-01$/.test(registro.competencia) ||
      typeof registro.nota !== "number" ||
      !Number.isFinite(registro.nota) ||
      registro.nota < 0 ||
      registro.nota > 100
    ) {
      problemas.push("Registro ou nota invalida.");
    }

    const filiaisCorrespondentes = identificarFiliais(
      registro?.filial,
      filiais
    );

    if (filiaisCorrespondentes.length !== 1) {
      problemas.push(
        filiaisCorrespondentes.length === 0
          ? "Filial nao encontrada no escopo."
          : "Filial ambigua entre empresas."
      );
    }

    const filial = filiaisCorrespondentes.length === 1
      ? filiaisCorrespondentes[0]
      : null;

    const chavePessoa = filial
      ? JSON.stringify([
          filial.id,
          registro.matricula.trim(),
        ])
      : null;

    const pessoa = chavePessoa
      ? pessoasPorFilialMatricula.get(chavePessoa)
      : null;

    if (filial && !pessoa) {
      problemas.push("Matricula nao encontrada na filial.");
    }

    if (
      pessoa &&
      normalizar(pessoa.nome) !== normalizar(registro.nome)
    ) {
      problemas.push("Nome diverge do cadastro RH.");
    }

    if (pessoa && pessoa.participa_programa !== true) {
      problemas.push("Colaborador nao participa do programa.");
    }

    const categoria = pessoa
      ? categoriasPorId.get(pessoa.categoria_id)
      : null;

    if (
      opcoes.usarHistorico !== true &&
      pessoa &&
      !categoria
    ) {
      problemas.push("Categoria nao definida no cadastro.");
    } else if (
      opcoes.usarHistorico !== true &&
      categoria &&
      normalizar(categoria.nome) !== normalizar(registro.segmento)
    ) {
      problemas.push("Segmento diverge da categoria cadastrada.");
    }

    if (pessoa) {
      const chaveNota = JSON.stringify([
        pessoa.id,
        registro.competencia,
      ]);

      if (vistos.has(chaveNota)) {
        problemas.push("Nota duplicada para colaborador e mes.");
      }
      vistos.add(chaveNota);
    }

    if (problemas.length) {
      erros.push({
        linha: registro?.linha ?? 0,
        problemas,
      });
      continue;
    }

    conciliados.push({
      linha: registro.linha,
      segmento: registro.segmento,
      colaboradorId: pessoa.id,
      filialId: filial.id,
      competencia: registro.competencia,
      nota: registro.nota,
      fonteDirigibilidade:
        registro.fonteDirigibilidade ?? null,
    });
  }

  return {
    total: registros.length,
    conciliados: conciliados.length,
    bloqueados: erros.length,
    registros: conciliados,
    erros,
    podeGravar: false,
    gravacaoExecutada: false,
  };
}

module.exports = { conciliarNotas };
