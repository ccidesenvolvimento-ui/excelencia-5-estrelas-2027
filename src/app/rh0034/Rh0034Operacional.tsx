"use client";

import { useEffect, useMemo, useState } from "react";
import { Cabecalho, BlocoTitulo } from "@/components/Elementos";
import PreviaRh0034 from "./PreviaRh0034";
import { nomeCategoriaRh0034 } from "./categorias-rh0034";
import styles from "./rh0034.module.css";
import ClassificacaoRh0034 from "./ClassificacaoRh0034";
import ConciliacaoClassificacaoRh0034 from "./ConciliacaoClassificacaoRh0034";

type Colaborador = {
  id: string;
  nome: string;
  matricula: string;
  filial_id: string;
  filial_nome?: string;
  funcao: string | null;
  situacao_rh: string | null;
  categoria_id: number | string | null;
  categorizacao_status?: string;
  participa_programa?: boolean;
};

export default function Rh0034Operacional({
  classificacaoHabilitada = false
}: {
  classificacaoHabilitada?: boolean;
}) {
  const [dados, setDados] = useState<Colaborador[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState("");
  const [busca, setBusca] = useState("");
  const [filial, setFilial] = useState("");
  const [pagina, setPagina] = useState(1);
  const [revisao, setRevisao] = useState(0);
  const [importacaoAberta, setImportacaoAberta] =
    useState(false);

  const [importacaoAutorizada, setImportacaoAutorizada] =
    useState(false);

  useEffect(() => {
    const controlador = new AbortController();

    async function consultarAutorizacao() {
      try {
        const resposta = await fetch(
          "/api/auth/piloto/sessao",
          {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
            signal: controlador.signal,
          }
        );

        if (!resposta.ok) {
          throw new Error("Sessão indisponível.");
        }

        const sessao = await resposta.json();

        const autorizado =
          sessao.autenticado === true &&
          sessao.administrador === true &&
          Array.isArray(sessao.permissoes) &&
          sessao.permissoes.includes("RH0034:Visualizar") &&
          sessao.permissoes.includes("importar:rh0034") &&
          Array.isArray(sessao.filiais) &&
          sessao.filiais.length > 0;

        if (!controlador.signal.aborted) {
          setImportacaoAutorizada(autorizado);
        }
      } catch {
        if (!controlador.signal.aborted) {
          setImportacaoAutorizada(false);
        }
      }
    }

    void consultarAutorizacao();

    return () => controlador.abort();
  }, []);
  const [classificacao, setClassificacao] =
    useState<Colaborador | null>(null);

  const [total, setTotal] = useState<number | null>(null);
  const [totalPaginas, setTotalPaginas] = useState<number | null>(null);

  useEffect(() => {
    const controlador = new AbortController();

    setCarregando(true);
    setErro("");
    setDados([]);
    setClassificacao(null);

    async function consultar() {
      try {
        const resposta = await fetch(
          `/api/corporativo/colaboradores?pagina=${pagina}`,
          {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
            signal: controlador.signal,
          }
        );

        if (!resposta.ok) {
          if (resposta.status === 401) {
            throw new Error("Sessão expirada. Faça login novamente.");
          }
          if (resposta.status === 403) {
            throw new Error(
              "Seu usuário não possui permissão para consultar a RH0034."
            );
          }
          throw new Error(
            "Não foi possível consultar os colaboradores."
          );
        }

        const resultado: unknown = await resposta.json();

        if (
          !resultado ||
          typeof resultado !== "object" ||
          !("colaboradores" in resultado) ||
          !Array.isArray(resultado.colaboradores)
        ) {
          throw new Error("Resposta inesperada do servidor.");
        }

        const registros = resultado.colaboradores as Colaborador[];

        if (!registros.every(
          item => item &&
            typeof item.id === "string" &&
            typeof item.nome === "string" &&
            typeof item.matricula === "string" &&
            typeof item.filial_id === "string"
        )) {
          throw new Error("Dados retornados em formato inesperado.");
        }

        const paginaRecebida =
          "pagina" in resultado ? resultado.pagina : undefined;

        if (
          typeof paginaRecebida !== "number" ||
          !Number.isSafeInteger(paginaRecebida) ||
          paginaRecebida !== pagina
        ) {
          throw new Error("Página inesperada na resposta.");
        }

        const meta = resultado as {
          total?: unknown;
          totalPaginas?: unknown;
        };

        if (
          meta.total !== null &&
          (!Number.isSafeInteger(meta.total) ||
            (meta.total as number) < 0)
        ) {
          throw new Error("Total inválido na resposta.");
        }

        if (
          meta.totalPaginas !== null &&
          (!Number.isSafeInteger(meta.totalPaginas) ||
            (meta.totalPaginas as number) < 0)
        ) {
          throw new Error("Paginação inválida na resposta.");
        }

        if (!controlador.signal.aborted) {
          setDados(registros);
          setTotal(meta.total as number | null);
          setTotalPaginas(meta.totalPaginas as number | null);
        }
      } catch (falha) {
        if (!controlador.signal.aborted) {
          setErro(
            falha instanceof Error
              ? falha.message
              : "Falha na consulta."
          );
        }
      } finally {
        if (!controlador.signal.aborted) {
          setCarregando(false);
        }
      }
    }

    void consultar();

    return () => controlador.abort();
  }, [pagina, revisao]);

  const filiais = useMemo(
    () => [...new Set(dados.map(p => p.filial_id))].sort(),
    [dados]
  );

  const nomesFiliais = useMemo(() => {
    const nomes = new Map<string, string>();

    for (const pessoa of dados) {
      if (
        typeof pessoa.filial_nome === "string" &&
        pessoa.filial_nome.trim()
      ) {
        nomes.set(
          pessoa.filial_id,
          pessoa.filial_nome.trim()
        );
      }
    }

    return nomes;
  }, [dados]);

  const exibidos = useMemo(() => dados.filter(p => {
    const termo = `${p.nome} ${p.matricula} ${p.funcao ?? ""}`
      .toLocaleLowerCase("pt-BR");

    return termo.includes(busca.toLocaleLowerCase("pt-BR")) &&
      (!filial || p.filial_id === filial);
  }), [dados, busca, filial]);

  return (
    <main className="rh0034-fase6">
      <div className={styles.cabecalhoOperacional}>
        <Cabecalho
          tag="CADASTRO CORPORATIVO / RH0034"
          titulo="Colaboradores"
          descricao="Consulta autenticada aos registros disponíveis nas filiais autorizadas para seu usuário."
        />

        {importacaoAutorizada && (
          <button
            type="button"
            className="botao"
            disabled={carregando || !!erro || !!classificacao}
            onClick={() => setImportacaoAberta(true)}
          >
            <svg
              width="19"
              height="19"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 16V3m-5 5 5-5 5 5"/>
              <path d="M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>
            </svg>
            Importar RH0034
          </button>
        )}
      </div>

      <div className="mod-grid-estatisticas">
        <div className="mod-estatistica">
          <small>Registros retornados</small>
          <strong>{carregando ? "—" : erro ? "—" : dados.length}</strong>
          <span>Registros disponíveis nesta página</span>
        </div>
        <div className="mod-estatistica">
          <small>Filiais na consulta</small>
          <strong>{carregando ? "—" : erro ? "—" : filiais.length}</strong>
          <span>Filiais identificadas nesta página</span>
        </div>
      </div>

      <section className="painel">
        <BlocoTitulo
          superior="CADASTRO / CONSULTA"
          titulo="Consulta de colaboradores"
          descricao="Pesquisa e filtros aplicados à página atual. Alterações e importações exigem validação e auditoria."
        />

        {sucesso && (
          <div
            className={styles.confirmacaoSucesso}
            role="status"
          >
            <span>{sucesso}</span>
            <button
              type="button"
              aria-label="Dispensar mensagem de sucesso"
              onClick={() => setSucesso("")}
            >
              ×
            </button>
          </div>
        )}

        {carregando && (
          <p role="status" tabIndex={-1}>
            Consultando colaboradores...
          </p>
        )}

        {erro && (
          <p role="alert">{erro}</p>
        )}

        {!carregando && !erro && (
          <>
            <div className="controles">
              <div className="campo">
                <label htmlFor="rh-operacional-busca">
                  Pesquisar colaborador
                </label>
                <input
                  id="rh-operacional-busca"
                  type="search"
                  value={busca}
                  onChange={e => setBusca(e.target.value)}
                  placeholder="Nome, matrícula ou função"
                />
              </div>

              <div className="campo">
                <label htmlFor="rh-operacional-filial">Filial</label>
                <select
                  id="rh-operacional-filial"
                  value={filial}
                  onChange={e => setFilial(e.target.value)}
                >
                  <option value="">Todas as filiais autorizadas</option>
                  {filiais.map(id => (
                    <option key={id} value={id}>
                      {nomesFiliais.get(id) ??
                        "Filial não identificada"}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <p role="status">
              Página {pagina}
              {totalPaginas !== null ? ` de ${totalPaginas || 1}` : ""}
              {" · "}
              {total !== null ? `${total} registro(s) no total autorizado` : "Total indisponível"}
              {" · "}
              {exibidos.length} registro(s) exibido(s) após os filtros locais.
            </p>

            <div className="tabela-scroll">
              <table className="tabela">
                <thead>
                  <tr>
                    <th>Nome</th>
                    <th>Matrícula</th>
                    <th>Filial</th>
                    <th>Função</th>
                    <th>Situação RH</th>
                    <th>Categoria</th>
                    <th>Classificação</th>
                  </tr>
                </thead>
                <tbody>
                  {exibidos.map(p => (
                    <tr key={p.id}>
                      <td><strong>{p.nome}</strong></td>
                      <td>{p.matricula}</td>
                      <td>
                        {nomesFiliais.get(p.filial_id) ??
                          "Filial não identificada"}
                      </td>
                      <td>{p.funcao ?? "Não informada"}</td>
                      <td>{p.situacao_rh ?? "Sem dados"}</td>
                      <td>
                        {p.categorizacao_status === "nao_participa"
                          ? "Não participa"
                          : nomeCategoriaRh0034(p.categoria_id)}
                      </td>
                      <td>
                        {p.categorizacao_status === "pendente" &&
                         p.categoria_id === null &&
                         p.participa_programa === false ? (
                          <button
                            type="button"
                            className="botao botao-secundario"
                            onClick={() => {
                              setSucesso("");
                              setClassificacao(p);
                            }}
                          >
                            Classificar
                          </button>
                        ) : (
                          <span>
                            {p.categorizacao_status === "nao_participa"
                              ? "Não participante"
                              : p.categoria_id !== null
                                ? "Classificado"
                                : "Indisponível"}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {exibidos.length === 0 && (
                    <tr>
                      <td colSpan={7}>
                        Nenhum colaborador encontrado nesta seleção.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="controles">
              <button
                className="botao botao-secundario"
                type="button"
                disabled={pagina <= 1}
                onClick={() => {
                  setPagina(p => Math.max(1, p - 1));
                  setBusca("");
                  setFilial("");
                }}
              >
                Página anterior
              </button>

              <button
                className="botao botao-secundario"
                type="button"
                disabled={
                  totalPaginas === null ||
                  pagina >= totalPaginas
                }
                onClick={() => {
                  setPagina(p => p + 1);
                  setBusca("");
                  setFilial("");
                }}
              >
                Próxima página
              </button>
            </div>
          </>
        )}
      </section>
      <ConciliacaoClassificacaoRh0034
        habilitada={classificacaoHabilitada}
        aoConfirmar={() => {
          setClassificacao(null);
          setRevisao(valor => valor + 1);
        }}
      />

      {classificacao && (
        <ClassificacaoRh0034
          key={classificacao.id}
          colaborador={classificacao}
          aoFechar={() => setClassificacao(null)}
          habilitada={classificacaoHabilitada}
          aoConfirmar={() => {
            setSucesso(
              `Classificação de ${classificacao.nome} confirmada com sucesso.`
            );
            setClassificacao(null);
            setRevisao(valor => valor + 1);
          }}
        />
      )}
      {importacaoAutorizada && importacaoAberta && (
        <PreviaRh0034
          aoFechar={() => setImportacaoAberta(false)}
          aoConfirmar={() => {
            setSucesso("Importação RH0034 confirmada com sucesso.");
            setPagina(1);
            setBusca("");
            setFilial("");
            setRevisao(valor => valor + 1);
          }}
        />
      )}
    </main>
  );
}
