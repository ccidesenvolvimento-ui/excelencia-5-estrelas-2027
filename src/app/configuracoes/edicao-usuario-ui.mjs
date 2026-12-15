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
