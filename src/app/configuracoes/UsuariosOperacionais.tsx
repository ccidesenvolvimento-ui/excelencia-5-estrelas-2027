"use client";

import {useEffect,useState,useRef,type FormEvent} from "react";
import {BlocoTitulo} from "@/components/Elementos";
import {filtrarUsuarios} from "./filtros-usuarios.mjs";
import EditorUsuario from "./EditorUsuario";
import {selecionarAutorizacao,enviarEdicaoUsuario} from "./edicao-usuario-ui.mjs";

type Usuario = {
  id:string;
  nome:string;
  administrador:boolean;
  ativo:boolean;
  criadoEm:string;
  filiais:string[];
  permissoes:string[];
};

type Filial = {
  id:string;
  nome:string;
  codigo:string|null;
};

type Dados = {
  usuarios:Usuario[];
  filiais:Filial[];
  permissoesDisponiveis:string[];
  podeCriar:boolean;
  autorizacoesEdicao?:unknown;
};

const API = "/api/administracao/usuarios";

const ROTULOS:Record<string,string> = {
  "importar:acidentes":"Importar acidentes",
  "importar:advertencias":"Importar advertências",
  "importar:produtividade":"Importar produtividade",
  "importar:dirigibilidade":"Importar dirigibilidade",
  "importar:jornada":"Importar jornada",
  "importar:treinamentos":"Importar treinamentos"
};

export default function UsuariosOperacionais(){

  const [dados,setDados]=useState<Dados|null>(null);
  const [carregando,setCarregando]=useState(true);
  const [erro,setErro]=useState("");
  const [revisao,setRevisao]=useState(0);

  const [nome,setNome]=useState("");
  const [email,setEmail]=useState("");
  const [senha,setSenha]=useState("");
  const [filiais,setFiliais]=useState<string[]>([]);
  const [permissoes,setPermissoes]=useState<string[]>([]);
  const [selecionado,setSelecionado]=useState("");
  const [editando,setEditando]=useState("");
  const [busca,setBusca]=useState("");
  const [situacao,setSituacao]=useState("todos");
  const [perfil,setPerfil]=useState("todos");
  const [filialFiltro,setFilialFiltro]=useState("");

  const [enviando,setEnviando]=useState(false);
  const [mensagem,setMensagem]=useState("");
  const [bloqueado,setBloqueado]=useState(false);
  const envio=useRef(false);

  const podeEnviar =
    dados?.podeCriar===true &&
    !enviando && !bloqueado;

  async function cadastrar(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if(!podeEnviar || envio.current) return;

    if(
      nome.trim().length<3 ||
      !email.includes("@") ||
      senha.length<12 ||
      new TextEncoder().encode(senha).length>72 ||
      !/[A-Z]/.test(senha) ||
      !/[a-z]/.test(senha) ||
      !/[0-9]/.test(senha) ||
      !/[^A-Za-z0-9]/.test(senha) ||
      !filiais.length ||
      !permissoes.some(p=>p.endsWith(":Visualizar"))
    ){
      setMensagem("Confira os dados e permissões.");
      return;
    }

    if(
      permissoes.some(p=>p.startsWith("importar:")) &&
      (
        !permissoes.includes("Importações:Visualizar") ||
        !permissoes.includes("Importações:Importar")
      )
    ){
      setMensagem("Selecione também acesso e importação no módulo Importações.");
      return;
    }

    envio.current=true;
    setEnviando(true);
    setMensagem("");

    try {
      const resposta=await fetch(API,{
        method:"POST",
        credentials:"same-origin",
        cache:"no-store",
        headers:{"Content-Type":"application/json"},
        signal:AbortSignal.timeout(90000),
        body:JSON.stringify({
          nome,email,senha,filiais,permissoes
        })
      });

      const r=await resposta.json();

      if(
        resposta.status===201 &&
        r.criado===true &&
        typeof r.usuarioId==="string"
      ){
        setNome("");
        setEmail("");
        setFiliais([]);
        setPermissoes([]);
        setMensagem("Usuário cadastrado com sucesso.");
        setRevisao(x=>x+1);
      }else{
        if(
          resposta.status>=500 ||
          resposta.status===409 ||
          resposta.status===422
        ) setBloqueado(true);

        setMensagem(
          (typeof r.erro==="string"
            ?r.erro:"Cadastro não confirmado.")+
          (typeof r.referencia==="string"
            ?" Referência: "+r.referencia:"")
        );
      }
    }catch{
      setBloqueado(true);
      setMensagem("Resultado desconhecido. Não repita antes da conferência administrativa.");
    }finally{
      setSenha("");
      setEnviando(false);
      envio.current=false;
    }
  }


  useEffect(()=>{

    const controller=new AbortController();

    async function carregar(){

      setCarregando(true);
      setErro("");
      setDados(null);

      try {

        const resposta=await fetch(API,{
          credentials:"same-origin",
          cache:"no-store",
          signal:AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(30000)
          ])
        });

        if(!resposta.ok){
          throw new Error("Consulta indisponível.");
        }

        const d=await resposta.json();

        if(
          !Array.isArray(d.usuarios)||
          !Array.isArray(d.filiais)||
          !Array.isArray(d.permissoesDisponiveis)
        ){
          throw new Error("Resposta inválida.");
        }

        if(!controller.signal.aborted){
          setDados(d);
          setSelecionado(anterior=>d.usuarios.some((u:Usuario)=>u.id===anterior)
            ?anterior:d.usuarios[0]?.id??"");
        }

      }catch{

        if(!controller.signal.aborted){
          setErro(
            "A gestão operacional ainda não está disponível ou sua sessão não possui autorização."
          );
        }

      }finally{

        if(!controller.signal.aborted){
          setCarregando(false);
        }

      }

    }

    void carregar();

    return ()=>controller.abort();

  },[revisao]);

  const usuariosFiltrados=filtrarUsuarios(dados?.usuarios??[],{
    busca,situacao,perfil,filial:filialFiltro
  });
  const usuario=usuariosFiltrados.find(u=>u.id===selecionado);
  const alvo=dados?.usuarios.find(u=>u.id===editando);
  const autorizacao=alvo?selecionarAutorizacao(alvo,dados?.autorizacoesEdicao):null;
  const podeEditar=(u:Usuario)=>!!selecionarAutorizacao(u,dados?.autorizacoesEdicao)&&!carregando&&!enviando;
  function abrirEditor(u:Usuario){
    if(!podeEditar(u))return;
    setSelecionado(u.id);
    setEditando(u.id);
    window.scrollTo({top:0,behavior:"smooth"});
  }
  function fecharEditor(){
    setEditando("");
    setDados(null);
    setCarregando(true);
    setRevisao(x=>x+1);
  }

  function alternar(
    lista:string[],
    valor:string
  ){
    return lista.includes(valor)
      ?lista.filter(x=>x!==valor)
      :[...lista,valor];
  }

  if(editando){
    if(!alvo||!autorizacao||!dados)return <section className="painel">
      <p role="alert">Edição individual não autorizada. Atualize a listagem.</p>
      <button type="button" className="botao botao-claro" onClick={fecharEditor}>Voltar à listagem</button>
    </section>;
    return <EditorUsuario usuario={alvo} filiais={dados.filiais}
      autorizacao={autorizacao} onCancelar={fecharEditor} onConfirmar={enviarEdicaoUsuario}/>;
  }

  return <>

    <div className="mod-grid-estatisticas">

      {[
        ["Usuários cadastrados",dados?.usuarios.length],
        ["Administradores",dados?.usuarios.filter(u=>u.administrador).length],
        ["Contas ativas",dados?.usuarios.filter(u=>u.ativo).length],
        ["Filiais disponíveis",dados?.filiais.length]
      ].map(([titulo,valor])=>
        <div className="mod-estatistica" key={titulo}>
          <small>{titulo}</small>
          <strong>{valor??"—"}</strong>
          <span>Escopo autorizado</span>
        </div>
      )}

    </div>

    <section className="painel">

      <BlocoTitulo
        superior="ADMINISTRAÇÃO"
        titulo="Usuários cadastrados"
        descricao="Perfis operacionais e seus acessos."
        acao={
          <button
            type="button"
            className="botao botao-claro"
            disabled={carregando}
            onClick={()=>setRevisao(x=>x+1)}
          >Atualizar</button>
        }
      />

      {carregando&&<p role="status">
        Consultando usuários...
      </p>}

      {erro&&<p role="alert" className="bloco-info">
        {erro}
      </p>}

      {dados&&<>

        <div className="controles" role="group" aria-label="Filtros de usuários">
          <div className="campo">
            <label htmlFor="usuarios-busca">Pesquisar por nome</label>
            <input id="usuarios-busca" type="search" value={busca} onChange={e=>setBusca(e.target.value)} placeholder="Nome do usuário"/>
          </div>
          <div className="campo">
            <label htmlFor="usuarios-situacao">Situação</label>
            <select id="usuarios-situacao" value={situacao} onChange={e=>setSituacao(e.target.value)}>
              <option value="todos">Todas</option><option value="ativo">Ativos</option><option value="inativo">Inativos</option>
            </select>
          </div>
          <div className="campo">
            <label htmlFor="usuarios-perfil">Perfil</label>
            <select id="usuarios-perfil" value={perfil} onChange={e=>setPerfil(e.target.value)}>
              <option value="todos">Todos</option><option value="administrador">Administradores</option><option value="usuario">Usuários</option>
            </select>
          </div>
          <div className="campo">
            <label htmlFor="usuarios-filial">Filial</label>
            <select id="usuarios-filial" value={filialFiltro} onChange={e=>setFilialFiltro(e.target.value)}>
              <option value="">Todas</option>
              {dados.filiais.map(f=><option key={f.id} value={f.id}>{f.codigo?`${f.codigo} · `:""}{f.nome}</option>)}
            </select>
          </div>
          <button type="button" className="botao botao-claro" onClick={()=>{setBusca("");setSituacao("todos");setPerfil("todos");setFilialFiltro("");}}>Limpar filtros</button>
        </div>
        <p role="status" className="nota-rodape">{usuariosFiltrados.length} de {dados.usuarios.length} usuários exibidos.</p>
        <div className="tabela-scroll">

          <table className="tabela">

            <thead><tr>
              <th>Nome</th>
              <th>Perfil</th>
              <th>Filiais</th>
              <th>Situação</th>
              <th>Ações</th>
            </tr></thead>

            <tbody>

              {usuariosFiltrados.map(u=><tr key={u.id}>

                <td>
                  <button
                    type="button"
                    className="botao botao-claro"
                    aria-pressed={selecionado===u.id}
                    onClick={()=>setSelecionado(u.id)}
                  >{u.nome}</button>
                </td>

                <td>{u.administrador?"Administrador":"Usuário"}</td>
                <td>{u.filiais.length}</td>
                <td><span className={u.ativo?"texto-sucesso":"texto-alerta"} style={{fontWeight:600}}>{u.ativo?"● Ativo":"○ Inativo"}</span></td>
                <td><button type="button" className="botao botao-claro" aria-label={"Editar "+u.nome}
                  disabled={!podeEditar(u)} onClick={()=>abrirEditor(u)}>Editar</button></td>

              </tr>)}

              {usuariosFiltrados.length===0&&<tr>
                <td colSpan={5}>{dados.usuarios.length===0?"Nenhum usuário no escopo.":"Nenhum usuário corresponde aos filtros."}</td>
              </tr>}

            </tbody>

          </table>

        </div>

        {usuario&&<div style={{marginTop:22}}>

          <BlocoTitulo
            superior="DETALHES DO ACESSO"
            titulo={usuario.nome}
            descricao="Filiais e permissões cadastradas no banco."
            acao={<button type="button" className="botao" disabled={!podeEditar(usuario)} onClick={()=>abrirEditor(usuario)}>Editar usuário</button>}
          />
          <p><strong>Filiais:</strong> {usuario.filiais.map(id=>dados.filiais.find(f=>f.id===id)?.nome??"Filial não disponível").join(", ")||"Nenhuma filial"}</p>

          <div className="mod-grupo-checks">

            {usuario.permissoes.map(p=>
              <label className="mod-check" key={p}>
                <input type="checkbox" checked readOnly disabled/>
                <span>{ROTULOS[p]??p}</span>
              </label>
            )}

          </div>

          <p className="nota-rodape">
            {podeEditar(usuario)?"Edição individual autorizada.":"Edição individual indisponível para este usuário."}
          </p>

        </div>}

      </>}

    </section>

    <section className="painel">

      <BlocoTitulo
        superior="NOVO ACESSO"
        titulo="Cadastrar usuário"
        descricao="Defina a identidade, as filiais e as permissões."
      />

      <form onSubmit={cadastrar}>
        <fieldset disabled={!podeEnviar}
          style={{border:0,padding:0,minWidth:0}}>

        <div className="dois-lados">

          <div>

            <div className="campo">
              <label htmlFor="operacional-nome">
                Nome completo
              </label>
              <input
                id="operacional-nome"
                value={nome}
                maxLength={120}
                onChange={e=>setNome(e.target.value)}
                disabled={!dados}
              />
            </div>

            <div className="campo" style={{marginTop:12}}>
              <label htmlFor="operacional-email">
                E-mail
              </label>
              <input
                id="operacional-email"
                type="email"
                autoComplete="off"
                value={email}
                maxLength={254}
                onChange={e=>setEmail(e.target.value)}
                disabled={!dados}
              />
            </div>

            <div className="campo" style={{marginTop:12}}>
              <label htmlFor="operacional-senha">
                Senha inicial
              </label>
              <input
                id="operacional-senha"
                type="password"
                autoComplete="new-password"
                value={senha}
                minLength={12}
                maxLength={72}
                onChange={e=>setSenha(e.target.value)}
                required
                disabled={!podeEnviar}
              />
              <small>
                Mínimo de 12 caracteres, com maiúsculas,
                minúsculas, números e símbolos.
              </small>
            </div>

            <h3 style={{marginTop:22}}>
              Filiais autorizadas
            </h3>

            <div className="mod-grupo-checks">

              {dados?.filiais.map(f=>
                <label className="mod-check" key={f.id}>
                  <input
                    type="checkbox"
                    checked={filiais.includes(f.id)}
                    onChange={()=>
                      setFiliais(a=>alternar(a,f.id))
                    }
                  />
                  <span>
                    {f.codigo?`${f.codigo} — `:""}
                    {f.nome}
                  </span>
                </label>
              )}

            </div>

          </div>

          <div>

            <h3>Permissões individuais</h3>

            <div className="mod-grupo-checks">

              {dados?.permissoesDisponiveis.map(p=>
                <label className="mod-check" key={p}>
                  <input
                    type="checkbox"
                    checked={permissoes.includes(p)}
                    onChange={()=>
                      setPermissoes(a=>alternar(a,p))
                    }
                  />
                  <span>{ROTULOS[p]??p}</span>
                </label>
              )}

            </div>

          </div>

        </div>

        <button
          type="submit"
          className="botao"
          style={{marginTop:22}}
          disabled={!podeEnviar}
        >{enviando?"Cadastrando...":"+ Criar usuário"}</button>
        </fieldset>

        <p className="nota-rodape">
          {dados?.podeCriar
            ?"Cadastro restrito ao escopo autorizado."
            :"Cadastro ainda não habilitado pelo servidor."}
        </p>


        {mensagem&&<p role="status" className="bloco-info">
          {mensagem}
        </p>}
      </form>

    </section>

  </>;

}
