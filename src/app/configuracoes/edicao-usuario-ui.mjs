/** @typedef {{nome:string,administrador:boolean,ativo:boolean,filiais:string[],permissoes:string[]}} EstadoUsuario */
/** @typedef {EstadoUsuario & {id:string}} Usuario */
/** @typedef {{nome:string,filiais:string[],permissoes:string[]}} Rascunho */
/** @typedef {{usuarioId:string,filiais:string[],permissoes:string[]}} Autorizacao */
/** @param {Usuario} usuario */
export function criarRascunho(usuario){
  return {nome:usuario.nome,filiais:[...usuario.filiais],permissoes:[...usuario.permissoes]};
}
/** @param {Usuario} usuario @param {Autorizacao|null|undefined} autorizacao */
export function podePrepararEdicao(usuario,autorizacao){
  return !!autorizacao && autorizacao.usuarioId===usuario.id && usuario.ativo===true &&
    usuario.administrador===false && usuario.filiais.every(f=>autorizacao.filiais.includes(f)) &&
    usuario.permissoes.every(p=>autorizacao.permissoes.includes(p));
}
/** Cria somente o contrato de edição; não realiza operações de rede.
 * @param {Usuario} usuario
 * @param {Rascunho} rascunho
 * @param {Autorizacao|null|undefined} autorizacao
 */
export function montarEdicao(usuario,rascunho,autorizacao){
  if(!autorizacao||!podePrepararEdicao(usuario,autorizacao))return null;
  const nome=rascunho.nome.trim(), filiais=[...rascunho.filiais], permissoes=[...rascunho.permissoes];
  if(nome.length<3||nome.length>120||/[\u0000-\u001f\u007f]/.test(rascunho.nome)||
    !filiais.length||filiais.length>200||new Set(filiais).size!==filiais.length||
    !permissoes.length||new Set(permissoes).size!==permissoes.length||
    !filiais.every(f=>autorizacao.filiais.includes(f))||
    !permissoes.every(p=>autorizacao.permissoes.includes(p))||
    !permissoes.some(p=>p.endsWith(":Visualizar")))return null;
  if(permissoes.some(p=>p.startsWith("importar:"))&&
    (!permissoes.includes("Importações:Visualizar")||!permissoes.includes("Importações:Importar")))return null;
  for(const [acao,consulta] of [
    ["Ranking e relatórios:Exportar","Ranking e relatórios:Visualizar"],
    ["Pendências:Exportar","Pendências:Visualizar"],
    ["Importações:Importar","Importações:Visualizar"]
  ])if(permissoes.includes(acao)&&!permissoes.includes(consulta))return null;
  return {usuarioId:usuario.id,nome,filiais,permissoes,estadoEsperado:{
    nome:usuario.nome,administrador:usuario.administrador,ativo:usuario.ativo,
    filiais:[...usuario.filiais],permissoes:[...usuario.permissoes]
  }};
}

/** @param {Usuario} usuario @param {unknown} capacidades @returns {Autorizacao|null} */
export function selecionarAutorizacao(usuario,capacidades){
  if(!Array.isArray(capacidades))return null;
  const alvos=capacidades.filter(a=>a&&a.usuarioId===usuario.id);
  if(alvos.length!==1)return null;
  const a=alvos[0];
  if(!Array.isArray(a.filiais)||!Array.isArray(a.permissoes)||
    !a.filiais.every(f=>typeof f==="string")||!a.permissoes.every(p=>typeof p==="string")||
    !a.filiais.length||!a.permissoes.length||
    new Set(a.filiais).size!==a.filiais.length||new Set(a.permissoes).size!==a.permissoes.length||
    !podePrepararEdicao(usuario,a))return null;
  return {usuarioId:a.usuarioId,filiais:[...a.filiais],permissoes:[...a.permissoes]};
}

/** @typedef {"confirmado"|"conflito"|"incerto"|"recusado"} ResultadoEdicao */
/** @param {NonNullable<ReturnType<typeof montarEdicao>>} payload @param {typeof fetch} requisitar @returns {Promise<ResultadoEdicao>} */
export async function enviarEdicaoUsuario(payload,requisitar=fetch){
  try{
    const resposta=await requisitar("/api/administracao/usuarios",{
      method:"PATCH",credentials:"same-origin",cache:"no-store",
      headers:{"Content-Type":"application/json"},
      signal:AbortSignal.timeout(30000),body:JSON.stringify(payload)
    });
    if(resposta.status===409)return "conflito";
    if([400,401,403,413,422].includes(resposta.status))return "recusado";
    if(resposta.status!==200)return "incerto";
    const r=await resposta.json(), e=r?.estado;
    const iguais=(/** @type {unknown} */ recebido,/** @type {string[]} */ esperado)=>
      Array.isArray(recebido)&&recebido.every(x=>typeof x==="string")&&
      JSON.stringify([...recebido].sort())===JSON.stringify([...esperado].sort());
    return r?.usuarioId===payload.usuarioId&&typeof r.alterado==="boolean"&&
      e?.nome===payload.nome&&e.administrador===false&&e.ativo===true&&
      iguais(e.filiais,payload.filiais)&&iguais(e.permissoes,payload.permissoes)?"confirmado":"incerto";
  }catch{return "incerto";}
}
