"use client";
import {useState} from "react";
import {Cabecalho,AvisoDemo} from "@/components/Elementos";
import {pessoas,avaliarPessoa,notasDe,ranking,mesesPeriodo,categorias,estrelas,pesos} from "@/lib/dados-demo";
function executarTestes(){const pessoa=(id:string)=>pessoas.find(p=>p.id===id)!;const resultados=[
 ["Matrícula composta entre empresas",new Set(pessoas.map(p=>`${p.empresa}/${p.matricula}`)).size===pessoas.length],
 ["Oito categorias definidas",categorias.length===8],
 ["Cinco pilares de nota",estrelas.length===5],
 ["Sucro: 3 meses no ciclo 1",mesesPeriodo("Sucro","ciclo1",0).join(",")==="2,3,4"],
 ["Demais segmentos: 4 meses no ciclo 1",mesesPeriodo("Florestal","ciclo1",0).join(",")==="0,1,2,3"],
 ["Segurança zero torna inelegível",avaliarPessoa(pessoa("m002"),"mensal",0).status==="Inelegível"],
 ["Ausência de treinamento gera pendência",avaliarPessoa(pessoa("m007"),"mensal",0).status==="Pendente"],
 ["Pendências não entram no ranking",!ranking("mensal",0).filter(r=>r.status!=="Pendente").some(r=>r.pessoa.id==="m007")],
 ["Inelegível não recebe posição",ranking("mensal",0).find(r=>r.pessoa.id==="m002")?.posicao===null],
 ["Soma dos pesos igual a 100%",Math.abs(Object.values(pesos).reduce((a,b)=>a+b,0)-1)<0.00001],
 ["Todos os valores de nota entre 0 e 100",pessoas.every(p=>Array.from({length:12},(_,mes)=>Object.values(notasDe(p,mes)).every(v=>v>=0&&v<=100)).every(Boolean))],
 ["Amostra restrita a motoristas e operadores",pessoas.every(p=>p.tipo==="Motorista"||p.tipo==="Operador")]
 ] as [string,boolean][];return resultados;}
function DiagnosticoDemo(){const [resultados,setResultados]=useState<[string,boolean][]>(()=>executarTestes());const [modulo,setModulo]=useState("Ranking"),[descricao,setDescricao]=useState("");const aprovados=resultados.filter(x=>x[1]).length;function exportar(){const payload={tipo:"Relato de erro (demonstração)",modulo,descricao,quando:new Date().toISOString(),testes:resultados.map(([nome,ok])=>({nome,ok})),sistema:"Excelência 5 Estrelas 2027",versao:"v0.6"};const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="relato-erro-5estrelas-demo.json";a.click();URL.revokeObjectURL(url)}function abrirIssue(){const titulo=`[DEMO] Erro em ${modulo}`; const corpo=`## Módulo\n${modulo}\n\n## Descrição / passos para reproduzir\n${descricao}\n\n## Ambiente\nExcelência 5 Estrelas v0.6 (dados fictícios)\n`;const url=`https://github.com/ccidesenvolvimento-ui/excelencia-5-estrelas-2027/issues/new?title=${encodeURIComponent(titulo)}&body=${encodeURIComponent(corpo)}`;window.open(url,"_blank","noopener,noreferrer");}return <main className="diagnostico-fase8"><Cabecalho tag="QUALIDADE · QA" titulo="Testes e registro de erros" descricao="Execute verificações de regras e gere um relato para enviar à equipe de desenvolvimento."/><AvisoDemo texto="Os testes abaixo rodam no navegador sobre uma base simulada; passar nos testes não certifica autenticação, RLS, importação Excel nem funcionamento em produção."/><div className="cards-metricas"><div className="metrica"><small>Testes aprovados</small><strong>{aprovados}/{resultados.length}</strong><span>Regras locais</span></div><div className="metrica"><small>Falhas detectadas</small><strong>{resultados.length-aprovados}</strong><span>Verificações de domínio</span></div><div className="metrica"><small>Backend protegido</small><strong>—</strong><span>Integração ainda não habilitada</span></div><div className="metrica"><small>Publicação</small><strong>DEMO</strong><span>Site estático</span></div></div><section className="painel"><div className="linha-acoes" style={{justifyContent:"space-between",marginBottom:16}}><h2 style={{margin:0}}>Verificações automáticas</h2><button className="botao botao-secundario" onClick={()=>setResultados(executarTestes())}>↻ Executar novamente</button></div><div className="tabela-scroll"><table className="tabela"><thead><tr><th>Verificação</th><th>Resultado</th></tr></thead><tbody>{resultados.map(([nome,ok])=><tr key={nome}><td>{nome}</td><td className={ok?"texto-sucesso":"texto-alerta"}>{ok?"✓ Aprovado":"✕ Falhou"}</td></tr>)}</tbody></table></div></section><section className="painel"><h2>Registrar uma observação</h2><div className="controles"><div className="campo"><label>Módulo</label><select value={modulo} onChange={e=>setModulo(e.target.value)}>{["Visão Geral","Ranking e relatórios","Pendências","Importações","RH0034","Configurações e acessos","Navegação","Outro"].map(x=><option key={x}>{x}</option>)}</select></div></div><div className="campo"><label>Descreva o erro e os passos para reproduzir</label><textarea rows={5} value={descricao} onChange={e=>setDescricao(e.target.value)} placeholder="Ex.: no Ranking, selecionar Sucro > Ciclo 2 > filial Jataí..."/></div><div style={{height:15}}/><div className="linha-acoes"><button className="botao" type="button" disabled={descricao.trim().length<5} onClick={abrirIssue}>Registrar Issue no GitHub ↗</button><button className="botao botao-secundario" type="button" disabled={descricao.trim().length<5} onClick={exportar}>↓ Baixar relato (JSON)</button></div><p className="nota-rodape">O botão abre um rascunho de Issue que precisa ser revisado e confirmado no GitHub; o JSON é baixado no computador, sem envio automático. Não inclua dados pessoais reais.</p></section></main>}


export default function Diagnostico() {
  if (
    process.env.NEXT_PUBLIC_EXCELENCIA_LOGIN_PILOTO_ENABLED
      === "true"
  ) {
    return (
      <main>
        <section className="painel">
          <header>
            <p>PROGRAMA EXCELÊNCIA 5 ESTRELAS 2027</p>
            <h1>Testes e erros</h1>
          </header>
          <h2>Funcionalidade em homologação</h2>
          <p>O painel de diagnóstico operacional ainda está em fase de integração.</p>
          <p role="status">Os testes demonstrativos não representam o estado real dos serviços.</p>
          <p>
            Nenhuma operação de gravação está habilitada
            nesta página.
          </p>
        </section>
      </main>
    );
  }

  return <DiagnosticoDemo />;
}
