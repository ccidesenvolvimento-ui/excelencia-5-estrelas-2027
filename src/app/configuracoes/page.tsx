"use client";

import UsuariosOperacionais from "./UsuariosOperacionais";

import {useMemo,useState,useSyncExternalStore,type SetStateAction} from "react";
import {AvisoDemo,Cabecalho,BlocoTitulo} from "@/components/Elementos";
import {categorias,estrelas,pesos,rotulos,pessoas} from "@/lib/dados-demo";

type Aba="regras"|"usuarios"|"seguranca"|"diagnostico";
type Perfil="Administrador"|"Analista"|"Consulta";
type UsuarioDemo={id:string;nome:string;perfil:Perfil;filiais:string[];permissoes:string[];ativo:boolean};
const OPERACOES=["Visualizar", "Importar", "Editar", "Exportar"];
const ABAS=["Visão geral","Ranking e relatórios","Pendências","Importações","RH0034","Configurações"];
const FILIAIS=[...new Set(pessoas.map(p=>p.filial))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
const ADMINS:UsuarioDemo[]=Array.from({length:3},(_,i)=>({id:`admin-${i+1}`,nome:`Administrador ${String(i+1).padStart(2,"0")}`,perfil:"Administrador",filiais:["Todas"],permissoes:[],ativo:true}));
const INICIAIS:UsuarioDemo[]=[...ADMINS,{id:"consulta-001",nome:"Usuário demonstração",perfil:"Consulta",filiais:["Lavras"],permissoes:["Visão geral:Visualizar","Ranking e relatórios:Visualizar"],ativo:true}];
const STORAGE="excelencia-5-estrelas-usuarios-demo-v06";
const abas:{id:Aba;nome:string}[]=[{id:"regras",nome:"Regras e ciclos"},{id:"usuarios",nome:"Usuários e acessos"},{id:"seguranca",nome:"Segurança e auditoria"},{id:"diagnostico",nome:"Diagnóstico do sistema"}];

const EVENTO_USUARIOS = "excelencia-usuarios-demo-alterados";
const EVENTO_ABA = "excelencia-configuracoes-aba-alterada";

function assinarUsuarios(atualizar: () => void) {
  window.addEventListener("storage", atualizar);
  window.addEventListener(EVENTO_USUARIOS, atualizar);
  return () => {
    window.removeEventListener("storage", atualizar);
    window.removeEventListener(EVENTO_USUARIOS, atualizar);
  };
}

function lerUsuarios() {
  try { return window.localStorage.getItem(STORAGE); }
  catch { return null; }
}

function validarUsuarios(texto: string | null): UsuarioDemo[] {
  try {
    const salvo: unknown = JSON.parse(texto || "null");
    if (
      Array.isArray(salvo) &&
      salvo.length >= 3 &&
      salvo.every(x =>
        x &&
        typeof x.id === "string" &&
        typeof x.nome === "string" &&
        Array.isArray(x.filiais) &&
        Array.isArray(x.permissoes) &&
        typeof x.ativo === "boolean" &&
        ["Administrador", "Analista", "Consulta"].includes(x.perfil)
      )
    ) return salvo as UsuarioDemo[];
  } catch { /* Preferencias locais invalidas */ }
  return INICIAIS;
}

function lerAba(): Aba {
  if (window.location.hash === "#usuarios") return "usuarios";
  if (window.location.hash === "#seguranca") return "seguranca";
  if (window.location.hash === "#diagnostico") return "diagnostico";
  return "regras";
}

function assinarAba(atualizar: () => void) {
  window.addEventListener("hashchange", atualizar);
  window.addEventListener(EVENTO_ABA, atualizar);
  return () => {
    window.removeEventListener("hashchange", atualizar);
    window.removeEventListener(EVENTO_ABA, atualizar);
  };
}

export default function Configuracoes(){
 const aba=useSyncExternalStore(assinarAba,lerAba,()=> "regras" as Aba);
 const textoUsuarios=useSyncExternalStore(
   assinarUsuarios,lerUsuarios,()=>null
 );
 const usuariosPersistidos=useMemo(
   ()=>validarUsuarios(textoUsuarios),[textoUsuarios]
 );
 const [usuariosVolateis,setUsuariosVolateis]=useState<UsuarioDemo[]|null>(null);
 const usuarios=usuariosVolateis??usuariosPersistidos;

 function setUsuarios(proximo: SetStateAction<UsuarioDemo[]>) {
   const valor=typeof proximo==="function"?proximo(usuarios):proximo;
   try {
     window.localStorage.setItem(STORAGE,JSON.stringify(valor));
     setUsuariosVolateis(null);
     window.dispatchEvent(new Event(EVENTO_USUARIOS));
   } catch {
     setUsuariosVolateis(valor);
   }
 }
 const [selecionado,setSelecionado]=useState("consulta-001");
 const [novoNome,setNovoNome]=useState("");
 const [novoPerfil,setNovoPerfil]=useState<Perfil>("Consulta");

 const [aviso,setAviso]=useState("");
 function mudarAba(proxima:Aba){
   window.history.replaceState(
     null,"",
     proxima==="regras"?window.location.pathname:`#${proxima}`
   );
   window.dispatchEvent(new Event(EVENTO_ABA));
 }
 const usuario=usuarios.find(u=>u.id===selecionado)??usuarios[0];
 function atualizar(alteracoes:Partial<UsuarioDemo>){if(!usuario||usuario.perfil==="Administrador")return;setUsuarios(atual=>atual.map(u=>u.id===usuario.id?{...u,...alteracoes}:u));setAviso("Preferências de demonstração alteradas somente neste navegador.")}
 function criarUsuario(){const nome=novoNome.trim();if(nome.length<3){setAviso("Preencha um nome fictício com pelo menos três caracteres.");return}
   const novo:UsuarioDemo={id:`teste-${Date.now()}`,nome,perfil:novoPerfil,filiais:novoPerfil==="Administrador"?["Todas"]:[],permissoes:[],ativo:true};
   setUsuarios(atual=>[...atual,novo]);setSelecionado(novo.id);setNovoNome("");setAviso("Perfil de teste criado localmente. Nenhuma conta real foi criada.");
 }
 function reset(){setUsuarios(INICIAIS);setSelecionado("consulta-001");setAviso("Simulação redefinida para os perfis fictícios iniciais.")}
 return <main className="configuracoes-fase7">
 <Cabecalho tag="ADMINISTRAÇÃO / PROGRAMA 2027" titulo="Configurações do sistema" descricao="Reúna metodologia, ciclos de avaliação, usuários, acessos por filial e requisitos de auditoria em uma só área."/>
 <AvisoDemo texto="Ambiente de homologação. As regras são informativas e a gestão de acessos está em integração."/>
 <div className="mod-tabbar" role="tablist" aria-label="Áreas de configurações">{abas.map(a=><button key={a.id} type="button" role="tab" aria-selected={aba===a.id} className="mod-tab" onClick={()=>mudarAba(a.id)}>{a.nome}</button>)}</div>
 {aba==="regras"&&<>
 <div className="mod-grid-estatisticas"><div className="mod-estatistica"><small>Categorias</small><strong>08</strong><span>Competitivas</span></div><div className="mod-estatistica"><small>Estrelas</small><strong>05</strong><span>Por avaliação</span></div><div className="mod-estatistica"><small>Ciclos</small><strong>03</strong><span>Além do anual</span></div><div className="mod-estatistica"><small>Fechamento mensal</small><strong>12</strong><span>Do mês seguinte</span></div></div>
 <div className="dois-lados"><section className="painel"><BlocoTitulo superior="METODOLOGIA" titulo="Pesos dos cinco pilares" descricao="Distribuição provisória, sujeita a aprovação final."/><div className="barras">{estrelas.map(e=><div key={e} className="barra-item"><span>{rotulos[e]}</span><div><i style={{width:`${pesos[e]*100}%`}}/></div><span>{pesos[e]*100}%</span></div>)}</div><p className="nota-rodape">Operadores utilizam critérios específicos para as estrelas operacionais.</p></section>
 <section className="painel"><BlocoTitulo superior="CALENDÁRIO" titulo="Períodos de avaliação" descricao="Ciclos diferentes para a operação Sucro."/><div className="tabela-scroll"><table className="tabela"><thead><tr><th>Período</th><th>Demais segmentos</th><th>Sucro</th></tr></thead><tbody><tr><td>Ciclo 1</td><td>Jan–Abr</td><td>Mar–Mai</td></tr><tr><td>Ciclo 2</td><td>Mai–Ago</td><td>Jun–Ago</td></tr><tr><td>Ciclo 3</td><td>Set–Dez</td><td>Set–Nov</td></tr><tr><td>Anual</td><td>Jan–Dez</td><td>Mar–Nov</td></tr></tbody></table></div></section></div>
 <section className="painel"><BlocoTitulo superior="ESTRUTURA COMPETITIVA" titulo="Oito categorias participantes" descricao="Categorias oficiais utilizadas nas avaliações do programa."/><div className="mod-categoria-lista">{categorias.map((c,i)=><div className="mod-categoria-item" key={c}><span className="rotulo-chave">{String(i+1).padStart(2,"0")} / CATEGORIA</span><div style={{marginTop:7}}>{c}</div></div>)}</div></section>
 <section className="painel"><BlocoTitulo superior="REGRAS TRANSVERSAIS" titulo="Princípios da avaliação"/><ol className="passos"><li>Segurança: 100 somente após validação das duas planilhas; 0 para quem tiver advertência ou acidente.</li><li>Qualquer estrela com zero elimina a elegibilidade do ciclo e do anual correspondente.</li><li>Nota ausente é pendência, nunca um zero automático.</li><li>Férias: estimativa apenas no fechamento de ciclo, sem alterar as cinco notas originais.</li><li>Fechamento mensal no dia 12 do mês seguinte, ou próximo dia útil se cair no fim de semana.</li><li>Alterações após fechamento: somente administradores e com auditoria.</li></ol></section>
 </>}
 {aba==="usuarios"&&<UsuariosOperacionais/>}
 {aba==="seguranca"&&<><section className="painel"><BlocoTitulo superior="SEGURANÇA CORPORATIVA" titulo="Requisitos antes de habilitar dados reais" descricao="A demonstração é pública, portanto não deve possuir dados pessoais, chaves privadas ou endpoints de edição reais."/><ol className="passos"><li>Autenticação corporativa segura (Supabase Auth ou provedor aprovado).</li><li>Row Level Security por usuário, filial e operação.</li><li>Backend autenticado para importação e validação integral das planilhas.</li><li>Auditoria imutável de alterações e fechamento da competência.</li><li>Exportações protegidas pelas mesmas regras do banco de dados.</li></ol></section><section className="painel"><BlocoTitulo superior="AUDITORIA" titulo="Registro de alterações — estrutura prevista"/><div className="tabela-scroll"><table className="tabela"><thead><tr><th>Data e hora</th><th>Responsável</th><th>Tipo de alteração</th><th>Antes / Depois</th></tr></thead><tbody><tr><td colSpan={4} className="mod-vazio">Sem registros: não existe auditoria conectada nesta demonstração.</td></tr></tbody></table></div></section></>}
  {aba==="diagnostico"&&
    <section className="painel">
      <BlocoTitulo
        superior="QUALIDADE E INTEGRIDADE"
        titulo="Diagnóstico do sistema"
        descricao="Área reservada ao acompanhamento técnico do programa."
      />
      <h3>Funcionalidade em homologação</h3>
      <p>Esta área será utilizada para acompanhar a integridade dos dados, o processamento das importações e as inconsistências operacionais.</p>
      <p role="status">
        O monitoramento operacional ainda não está conectado.
        Nenhum indicador demonstrativo representa o estado real dos serviços.
      </p>
      <p className="nota-rodape">
        Nenhuma operação de gravação está habilitada nesta área.
      </p>
    </section>
  }
 </main>;
}
