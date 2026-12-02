"use client";
import PreviaNotasOperacional from "./PreviaNotasOperacional";
import {useState} from "react";
import {AvisoDemo,Cabecalho,BlocoTitulo} from "@/components/Elementos";
import {modelos} from "@/lib/modelos";
import {meses} from "@/lib/dados-demo";
export default function Importacoes(){
 const [tipo,setTipo]=useState("");const [mes,setMes]=useState(3);const [arquivo,setArquivo]=useState<File|null>(null);const [resultado,setResultado]=useState("");
 const base=process.env.NEXT_PUBLIC_BASE_PATH??"";
 function checar(){if(!tipo){setResultado("Escolha o modelo de importação.");return}if(!arquivo){setResultado("Selecione um arquivo antes de verificar.");return}if(!/\.xlsx$/i.test(arquivo.name)){setResultado("Arquivo inválido: selecione uma planilha .xlsx.");return}if(arquivo.size===0){setResultado("Arquivo vazio. Selecione uma planilha preenchida.");return}if(arquivo.size>10*1024*1024){setResultado("Arquivo maior que o limite de 10 MB desta demonstração.");return}setResultado(`Pré-verificação local: ${arquivo.name} (${(arquivo.size/1024).toFixed(1)} KB) selecionado para ${meses[mes]}/2027. Nenhum dado foi lido, validado ou importado.`)}

 if (
   process.env.NEXT_PUBLIC_IMPORTACOES_NOTAS_PREVIA_ENABLED === "true"
 ) {
   return <PreviaNotasOperacional/>;
 }
 return <main className="importacoes-fase5">
 <Cabecalho tag="PADRONIZAÇÃO DE DADOS / 2027" titulo="Importações e modelos" descricao="Baixe os modelos Excel oficiais e conheça o fluxo previsto de validação de dados para cada estrela."/>
 <AvisoDemo texto="O upload demonstrativo apenas verifica o arquivo localmente. Não lê o Excel, não confere matrículas e não envia dados. Não utilize RH0034 nem arquivos reais neste site público."/>
 <div className="mod-grid-estatisticas"><div className="mod-estatistica"><small>Modelos disponíveis</small><strong>06</strong><span>Arquivos XLSX</span></div><div className="mod-estatistica"><small>Estrelas avaliadas</small><strong>05</strong><span>Segurança em dois arquivos</span></div><div className="mod-estatistica"><small>Validação real</small><strong>—</strong><span>Aguardando backend</span></div><div className="mod-estatistica"><small>Importações confirmadas</small><strong>00</strong><span>Ambiente demonstrativo</span></div></div>
 <section className="painel"><BlocoTitulo superior="DOCUMENTOS OFICIAIS" titulo="Modelos para preenchimento" descricao="Baixe o arquivo correto, preencha as colunas e mantenha a estrutura padronizada."/><div className="lista-modelos">{modelos.map((m,i)=><article className="modelo" key={m.id}><div><span className="rotulo-chave">MODELO {String(i+1).padStart(2,"0")}</span><h3>{m.titulo}</h3><p>{m.subtitulo}</p></div><a className="botao botao-secundario" href={`${base}/modelos/${m.arquivo}`} download={m.arquivo} aria-label={`Baixar modelo ${m.titulo}`}>↓ Baixar XLSX</a></article>)}</div></section>
 <section className="painel"><BlocoTitulo superior="TESTE DE INTERFACE / SEM UPLOAD" titulo="Pré-verificação de arquivo" descricao="Somente extensão, tamanho e identificação do arquivo; sem processamento de linhas."/><div className="form-grid"><div className="campo"><label htmlFor="modelo-tipo">Tipo de planilha</label><select id="modelo-tipo" value={tipo} onChange={e=>{setTipo(e.target.value);setResultado("")}}><option value="">Selecione um modelo</option>{modelos.map(m=><option key={m.id} value={m.id}>{m.titulo}</option>)}</select></div><div className="campo"><label htmlFor="modelo-mes">Competência</label><select id="modelo-mes" value={mes} onChange={e=>setMes(Number(e.target.value))}>{meses.map((m,i)=><option key={m} value={i}>{m}/2027</option>)}</select></div><div className="campo"><label htmlFor="modelo-arquivo">Arquivo XLSX</label><input id="modelo-arquivo" type="file" accept=".xlsx" onChange={e=>{setArquivo(e.target.files?.[0]??null);setResultado("")}}/></div></div><button type="button" className="botao" disabled={!tipo} onClick={checar}>Verificar seleção (demo)</button>{resultado&&<div className="bloco-info" role="status">{resultado}</div>}<p className="nota-rodape">Os relatórios de Segurança contêm apenas nomes penalizados e descrições. A competência é definida na tela de importação. Dirigibilidade requer fonte Gobrax, Max Track ou IDT.</p></section>
 <section className="painel"><BlocoTitulo superior="PROCESSO FUTURO" titulo="Validação e confirmação das importações"/><ol className="passos"><li>Selecionar a competência e o tipo de planilha.</li><li>Enviar o arquivo ao backend autenticado e validar todas as linhas.</li><li>Conferir existência da matrícula na RH0034, filial, categoria, notas, fontes e duplicidades.</li><li>Rejeitar o lote inteiro se houver qualquer inconsistência, exibindo os erros por linha.</li><li>Confirmar a importação, com registro de responsável e auditoria.</li></ol></section>
 </main>;
}
