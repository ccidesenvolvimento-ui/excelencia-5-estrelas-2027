"use client";

import { useState, type FormEvent } from "react";
import { BlocoTitulo, Cabecalho } from "@/components/Elementos";
import { modelos } from "@/lib/modelos";

const TIPOS = [
  "produtividade",
  "dirigibilidade",
  "jornada",
  "treinamentos",
] as const;

type Tipo = (typeof TIPOS)[number];

type Resultado = {
  tipo: string;
  total: number;
  validos: number;
  invalidos: number;
  erros: Array<{
    linha: number;
    problemas: string[];
  }>;
  errosOmitidos: number;
  podeConfirmar: false;
  gravacaoExecutada: false;
  aviso: string;
  comparacaoNotas: {
    total: number;
    novasPotenciais: number;
    inalteradas: number;
    conflitos: number;
    protegidasPorAjuste: number;
    erros: Array<{
      competencia: string | null;
      problemas: string[];
    }>;
    errosOmitidos: number;
    coberturaGlobalVerificada: false;
    podeGravar: false;
    gravacaoExecutada: false;
  };
  conciliacao: {
    total: number;
    conciliados: number;
    bloqueados: number;
    erros: Array<{
      linha: number;
      problemas: string[];
    }>;
    errosOmitidos: number;
    coberturaGlobalVerificada: false;
    podeGravar: false;
    gravacaoExecutada: false;
  };
};

const MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export default function PreviaNotasOperacional() {
  const [tipo, setTipo] = useState<Tipo>("produtividade");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);

  async function analisar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();

    if (!arquivo || carregando) return;

    setResultado(null);
    setErro("");

    if (
      !arquivo.name.toLowerCase().endsWith(".xlsx") ||
      arquivo.size === 0 ||
      arquivo.size > 10 * 1024 * 1024
    ) {
      setErro("Selecione um XLSX não vazio de até 10 MB.");
      return;
    }

    setCarregando(true);

    try {
      const resposta = await fetch(
        `/api/importacoes/notas/previa?tipo=${encodeURIComponent(tipo)}`,
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            "Content-Type": MIME,
          },
          body: arquivo,
        }
      );

      const dados: unknown = await resposta.json();

      if (!resposta.ok) {
        const mensagem =
          dados &&
          typeof dados === "object" &&
          "erro" in dados &&
          typeof dados.erro === "string"
            ? dados.erro
            : "Falha na validação da planilha.";

        throw new Error(mensagem);
      }

      if (!dados || typeof dados !== "object") {
        throw new Error("Resposta inválida.");
      }

      const previa = dados as Partial<Resultado>;

      if (
        previa.tipo !== tipo ||
        !Number.isSafeInteger(previa.total) ||
        !Number.isSafeInteger(previa.validos) ||
        !Number.isSafeInteger(previa.invalidos) ||
        !Array.isArray(previa.erros) ||
        !Number.isSafeInteger(previa.errosOmitidos) ||
        previa.podeConfirmar !== false ||
        previa.gravacaoExecutada !== false ||
        !previa.conciliacao ||
        !previa.comparacaoNotas ||
        !Number.isSafeInteger(previa.comparacaoNotas.total) ||
        !Number.isSafeInteger(previa.comparacaoNotas.novasPotenciais) ||
        !Number.isSafeInteger(previa.comparacaoNotas.inalteradas) ||
        !Number.isSafeInteger(previa.comparacaoNotas.conflitos) ||
        !Number.isSafeInteger(previa.comparacaoNotas.protegidasPorAjuste) ||
        !Number.isSafeInteger(previa.comparacaoNotas.errosOmitidos) ||
        !Array.isArray(previa.comparacaoNotas.erros) ||
        previa.comparacaoNotas.coberturaGlobalVerificada !== false ||
        previa.comparacaoNotas.podeGravar !== false ||
        previa.comparacaoNotas.gravacaoExecutada !== false ||
        !Number.isSafeInteger(previa.conciliacao.total) ||
        !Number.isSafeInteger(previa.conciliacao.conciliados) ||
        !Number.isSafeInteger(previa.conciliacao.bloqueados) ||
        !Array.isArray(previa.conciliacao.erros) ||
        !Number.isSafeInteger(previa.conciliacao.errosOmitidos) ||
        previa.conciliacao.coberturaGlobalVerificada !== false ||
        previa.conciliacao.podeGravar !== false ||
        previa.conciliacao.gravacaoExecutada !== false
      ) {
        throw new Error("Prévia inconsistente.");
      }

      if (
        (previa.total ?? -1) < 0 ||
        (previa.validos ?? -1) < 0 ||
        (previa.invalidos ?? -1) < 0 ||
        (previa.errosOmitidos ?? -1) < 0 ||
        previa.total !==
          (previa.validos ?? 0) + (previa.invalidos ?? 0) ||
        previa.erros.length + (previa.errosOmitidos ?? 0) !==
          previa.invalidos ||
        !previa.erros.every(item =>
          item &&
          Number.isSafeInteger(item.linha) &&
          Array.isArray(item.problemas) &&
          item.problemas.every(p => typeof p === "string")
        )
      ) {
        throw new Error("Contagem ou formato dos erros inválido.");
      }

      if (
        previa.conciliacao.total !== previa.validos ||
        previa.conciliacao.conciliados < 0 ||
        previa.conciliacao.bloqueados < 0 ||
        previa.conciliacao.conciliados +
          previa.conciliacao.bloqueados !== previa.validos ||
        previa.conciliacao.errosOmitidos < 0 ||
        previa.conciliacao.erros.length +
          previa.conciliacao.errosOmitidos !==
          previa.conciliacao.bloqueados ||
        !previa.conciliacao.erros.every(item =>
          item &&
          Number.isSafeInteger(item.linha) &&
          Array.isArray(item.problemas) &&
          item.problemas.every(p => typeof p === "string")
        )
      ) {
        throw new Error("Conciliação inconsistente.");
      }

      if (
        previa.comparacaoNotas.total !==
          previa.conciliacao.conciliados ||
        previa.comparacaoNotas.novasPotenciais < 0 ||
        previa.comparacaoNotas.inalteradas < 0 ||
        previa.comparacaoNotas.conflitos < 0 ||
        previa.comparacaoNotas.protegidasPorAjuste < 0 ||
        previa.comparacaoNotas.novasPotenciais +
          previa.comparacaoNotas.inalteradas +
          previa.comparacaoNotas.conflitos !==
          previa.comparacaoNotas.total ||
        previa.comparacaoNotas.protegidasPorAjuste >
          previa.comparacaoNotas.conflitos ||
        previa.comparacaoNotas.errosOmitidos < 0 ||
        previa.comparacaoNotas.erros.length +
          previa.comparacaoNotas.errosOmitidos !==
          previa.comparacaoNotas.conflitos
      ) {
        throw new Error("Comparação de notas inconsistente.");
      }

      setResultado(previa as Resultado);
    } catch (falha) {
      setErro(
        falha instanceof Error
          ? falha.message
          : "Falha ao analisar a planilha."
      );
    } finally {
      setCarregando(false);
    }
  }

  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

  return (
    <main className="importacoes-fase5">
      <Cabecalho
        tag="AVALIAÇÕES / HOMOLOGAÇÃO 2027"
        titulo="Importações e modelos"
        descricao="Análise autenticada de Produtividade, Dirigibilidade, Jornada e Treinamentos."
      />

      <section className="painel">
        <BlocoTitulo
          superior="ARQUIVOS EXCEL"
          titulo="Modelos para preenchimento"
          descricao="Utilize os modelos padronizados."
        />

        <div className="lista-modelos">
          {modelos.map(modelo => (
            <article className="modelo" key={modelo.id}>
              <div>
                <h3>{modelo.titulo}</h3>
                <p>{modelo.subtitulo}</p>
              </div>

              <a
                className="botao botao-secundario"
                href={`${base}/modelos/${modelo.arquivo}`}
                download={modelo.arquivo}
              >
                Baixar XLSX
              </a>
            </article>
          ))}
        </div>
      </section>

      <section className="painel">
        <BlocoTitulo
          superior="VALIDAÇÃO DE PLANILHA"
          titulo="Prévia das avaliações"
          descricao="Nenhum registro será gravado nesta etapa."
        />

        <form onSubmit={analisar}>
          <div className="form-grid">
            <div className="campo">
              <label htmlFor="notas-tipo">Pilar</label>
              <select
                id="notas-tipo"
                value={tipo}
                disabled={carregando}
                onChange={evento => {
                  setTipo(evento.target.value as Tipo);
                  setResultado(null);
                  setErro("");
                }}
              >
                {TIPOS.map(valor => (
                  <option key={valor} value={valor}>
                    {valor.charAt(0).toUpperCase() + valor.slice(1)}
                  </option>
                ))}
              </select>
            </div>

            <div className="campo">
              <label htmlFor="notas-arquivo">Planilha XLSX</label>
              <input
                id="notas-arquivo"
                type="file"
                accept=".xlsx"
                disabled={carregando}
                onChange={evento => {
                  setArquivo(evento.target.files?.[0] ?? null);
                  setResultado(null);
                  setErro("");
                }}
              />
            </div>
          </div>

          <button
            type="submit"
            className="botao"
            disabled={!arquivo || carregando}
          >
            {carregando ? "Analisando..." : "Analisar planilha"}
          </button>
        </form>

        {erro && <p role="alert">{erro}</p>}

        {resultado && (
          <div role="status">
            <h3>Resultado da validação</h3>

            <p><strong>Registros:</strong> {resultado.total}</p>
            <p><strong>Válidos:</strong> {resultado.validos}</p>
            <p><strong>Com erro:</strong> {resultado.invalidos}</p>

            {resultado.erros.length > 0 && (
              <>
                <h3>Inconsistências</h3>
                <ul>
                  {resultado.erros.map((item, i) => (
                    <li key={`${item.linha}-${i}`}>
                      Linha {item.linha}: {item.problemas.join("; ")}
                    </li>
                  ))}
                </ul>
              </>
            )}

            {resultado.errosOmitidos > 0 && (
              <p>
                Mais {resultado.errosOmitidos} erros não exibidos.
              </p>
            )}

            <h3>Conciliação com o cadastro autorizado</h3>

            <p>
              <strong>Notas conciliadas:</strong>{" "}
              {resultado.conciliacao.conciliados}
            </p>
            <p>
              <strong>Bloqueadas pelo cadastro:</strong>{" "}
              {resultado.conciliacao.bloqueados}
            </p>

            {resultado.conciliacao.erros.length > 0 && (
              <ul>
                {resultado.conciliacao.erros.map((item, i) => (
                  <li key={`cadastro-${item.linha}-${i}`}>
                    Linha {item.linha}: {item.problemas.join("; ")}
                  </li>
                ))}
              </ul>
            )}

            {resultado.conciliacao.errosOmitidos > 0 && (
              <p>
                Mais {resultado.conciliacao.errosOmitidos}{" "}
                divergências não exibidas.
              </p>
            )}

            <h3>Notas existentes e ajustes</h3>
            <p>
              <strong>Novas potenciais:</strong>{" "}
              {resultado.comparacaoNotas.novasPotenciais}
            </p>
            <p>
              <strong>Notas inalteradas:</strong>{" "}
              {resultado.comparacaoNotas.inalteradas}
            </p>
            <p>
              <strong>Conflitos:</strong>{" "}
              {resultado.comparacaoNotas.conflitos}
            </p>
            <p>
              <strong>Protegidas por ajuste:</strong>{" "}
              {resultado.comparacaoNotas.protegidasPorAjuste}
            </p>

            {resultado.comparacaoNotas.erros.length > 0 && (
              <ul>
                {resultado.comparacaoNotas.erros.map((item, i) => (
                  <li key={`nota-${i}`}>
                    {item.competencia ?? "Competência não definida"}:
                    {" "}{item.problemas.join("; ")}
                  </li>
                ))}
              </ul>
            )}

            {resultado.comparacaoNotas.errosOmitidos > 0 && (
              <p>
                Mais {resultado.comparacaoNotas.errosOmitidos}{" "}
                conflitos não exibidos.
              </p>
            )}

            <p>
              <strong>Importação não confirmada.</strong>{" "}
              A conciliação cobre somente filiais autorizadas.
              Notas existentes, ajustes administrativos e histórico
              de categorias ainda exigem validação.
            </p>
          </div>
        )}
      </section>

      <section className="painel">
        <p>
          Segurança utiliza dois relatórios independentes:
          advertências e acidentes. A ausência de registros
          não autoriza nota 100 automaticamente.
        </p>
      </section>
    </main>
  );
}
