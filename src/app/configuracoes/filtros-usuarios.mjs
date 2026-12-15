/** @typedef {{nome:string,ativo:boolean,administrador:boolean,filiais:string[]}} UsuarioFiltravel */
/** @typedef {{busca:string,situacao:string,perfil:string,filial:string}} Filtros */
/** @param {string} texto */
function normalizar(texto){
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR").trim();
}
/**
 * Filtra exclusivamente a listagem já autorizada pelo servidor.
 * @template {UsuarioFiltravel} T
 * @param {readonly T[]} usuarios
 * @param {Filtros} filtros
 * @returns {T[]}
 */
export function filtrarUsuarios(usuarios,filtros){
  const busca=normalizar(filtros.busca);
  return usuarios.filter(u=>
    (!busca||normalizar(u.nome).includes(busca)) &&
    (filtros.situacao==="todos"||(filtros.situacao==="ativo"&&u.ativo)||(filtros.situacao==="inativo"&&!u.ativo)) &&
    (filtros.perfil==="todos"||(filtros.perfil==="administrador"&&u.administrador)||(filtros.perfil==="usuario"&&!u.administrador)) &&
    (!filtros.filial||u.filiais.includes(filtros.filial))
  );
}
