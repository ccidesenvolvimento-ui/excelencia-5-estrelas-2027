"use client";

import {useState,useRef,type FormEvent} from "react";
import {BlocoTitulo} from "@/components/Elementos";
import {criarRascunho,montarEdicao,podePrepararEdicao} from "./edicao-usuario-ui.mjs";

type Usuario = Parameters<typeof criarRascunho>[0];
type Autorizacao = NonNullable<Parameters<typeof montarEdicao>[2]>;
type Payload = NonNullable<ReturnType<typeof montarEdicao>>;
type Filial = {id:string;nome:string;codigo:string|null};
type Props = {
  usuario:Usuario;
  filiais:Filial[];
  autorizacao:Autorizacao|null;
  onCancelar:()=>void;
  // Adaptador fornecido apenas com autorização individual emitida pelo servidor.
  onConfirmar?:(dados:Payload)=>Promise<"confirmado"|"conflito"|"incerto"|"recusado">;
};

function Formulario({usuario,filiais,autorizacao,onCancelar,onConfirmar}:Props){
  const [original]=useState(()=>({...usuario,filiais:[...usuario.filiais],permissoes:[...usuario.permissoes]}));
  const [rascunho,setRascunho]=useState(()=>criarRascunho(original));
  const [estado,setEstado]=useState<"pronto"|"enviando"|"confirmado"|"conflito"|"incerto"|"recusado">("pronto");
  const [revisar,setRevisar]=useState(false);
  const envio=useRef(false);
  const payload=montarEdicao(original,rascunho,autorizacao);
  const alterado=rascunho.nome.trim()!==original.nome||
    JSON.stringify([...rascunho.filiais].sort())!==JSON.stringify([...original.filiais].sort())||
    JSON.stringify([...rascunho.permissoes].sort())!==JSON.stringify([...original.permissoes].sort());
  const permitido=podePrepararEdicao(original,autorizacao)&&podePrepararEdicao(usuario,autorizacao);
  const atualizado=JSON.stringify(original)===JSON.stringify(usuario);
  const habilitado=permitido&&atualizado&&estado==="pronto";
  const disponivel=filiais.filter(f=>autorizacao?.filiais.includes(f.id));
  const todasFiliaisConhecidas=original.filiais.every(id=>disponivel.some(f=>f.id===id));
  function alternar(campo:"filiais"|"permissoes",valor:string){
    setRascunho(a=>({...a,[campo]:a[campo].includes(valor)?a[campo].filter(x=>x!==valor):[...a[campo],valor]}));
    setRevisar(false);
  }
  async function confirmar(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(!payload||!habilitado||!todasFiliaisConhecidas||!alterado||!onConfirmar||envio.current)return;
    if(!revisar){setRevisar(true);return;}
    envio.current=true;
    setEstado("enviando");
    try {setEstado(await onConfirmar(payload));}
    catch {setEstado("incerto");}
    finally {envio.current=false;}
  }
  return <section className="painel">
    <BlocoTitulo superior="GESTÃO DE ACESSOS" titulo="Editar usuário" descricao="Nome, filiais e permissões individuais."/>
    {!permitido&&<p role="alert" className="bloco-info">Edição individual não autorizada.</p>}
    {!atualizado&&<p role="alert" className="bloco-info">O cadastro mudou. Feche e consulte novamente antes de editar.</p>}
    {!todasFiliaisConhecidas&&<p role="alert" className="bloco-info">Uma filial do cadastro não está disponível. Consulte novamente.</p>}
    {!onConfirmar&&<p className="nota-rodape">Preparação da interface: salvamento indisponível até a integração autorizada.</p>}
    <form onSubmit={confirmar}>
      <fieldset disabled={!habilitado||!todasFiliaisConhecidas||revisar} style={{border:0,padding:0,minWidth:0}}>
        <div className="campo">
          <label htmlFor="edicao-usuario-nome">Nome completo</label>
          <input id="edicao-usuario-nome" value={rascunho.nome} minLength={3} maxLength={120} required onChange={e=>setRascunho(a=>({...a,nome:e.target.value}))}/>
        </div>
        <div className="dois-lados">
          <div><h3>Filiais autorizadas</h3><div className="mod-grupo-checks">
            {disponivel.map(f=><label className="mod-check" key={f.id}><input type="checkbox" checked={rascunho.filiais.includes(f.id)} onChange={()=>alternar("filiais",f.id)}/><span>{f.codigo?f.codigo+" · ":""}{f.nome}</span></label>)}
          </div></div>
          <div><h3>Permissões individuais</h3><div className="mod-grupo-checks">
            {autorizacao?.permissoes.map(p=><label className="mod-check" key={p}><input type="checkbox" checked={rascunho.permissoes.includes(p)} onChange={()=>alternar("permissoes",p)}/><span>{p}</span></label>)}
          </div></div>
        </div>
      </fieldset>
      {habilitado&&!payload&&<p role="status" className="nota-rodape">Confira o nome, as filiais e as dependências entre permissões.</p>}
      {revisar&&estado==="pronto"&&<p role="status" className="bloco-info">Confirme as alterações para {original.nome}. Elas afetarão o acesso deste usuário.</p>}
      {estado==="enviando"&&<p role="status">Aguardando confirmação do servidor...</p>}
      {estado==="confirmado"&&<p role="status">Alteração confirmada. Feche para atualizar a listagem.</p>}
      {estado==="conflito"&&<p role="alert">O usuário foi alterado. Feche e atualize antes de tentar novamente.</p>}
      {estado==="incerto"&&<p role="alert">Resultado não confirmado. Consulte o cadastro antes de repetir.</p>}
      {estado==="recusado"&&<p role="alert">Edição recusada. Consulte novamente as autorizações.</p>}
      <div className="linha-acoes">
        <button type="button" className="botao botao-claro" disabled={estado==="enviando"} onClick={revisar&&estado==="pronto"?()=>setRevisar(false):onCancelar}>{revisar&&estado==="pronto"?"Revisar dados":"Fechar"}</button>
        <button type="submit" className="botao" disabled={!habilitado||!payload||!alterado||!onConfirmar||!todasFiliaisConhecidas}>{revisar?"Confirmar alteração":"Revisar alteração"}</button>
      </div>
    </form>
  </section>;
}

// O formulário recebe exclusivamente a capacidade individual devolvida pelo servidor.
export default function EditorUsuario(props:Props){
  return <Formulario key={props.usuario.id} {...props}/>;
}
