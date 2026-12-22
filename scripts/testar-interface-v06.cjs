// Testes estáticos de integração da navegação e exportações, sem dependências externas.
// Atualização v1.1.2: valida a exportação XLSX com ExcelJS e a lista filtrada.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const menu = read('src/components/Navegacao.tsx');
const ranking = read('src/app/ranking/page.tsx');
const pdf = read('src/lib/relatorio-ranking-pdf.ts');
const config = read('src/app/configuracoes/page.tsx');
const usuarios = read('src/app/configuracoes/UsuariosOperacionais.tsx');
const css = read('src/app/modulos.css');
const pendencias = read('src/app/pendencias/page.tsx');
const exportadorPendencias = read('src/lib/exportar-pendencias-xlsx.ts');
const importacoes = read('src/app/importacoes/page.tsx');
const pacote = JSON.parse(read('package.json'));

const resultados = [
 ['Menu contém as sete áreas atuais e diagnóstico em Configurações', ['/visao-geral','/ranking','/pendencias','/importacoes','/rh0034','/ajustes-notas','/configuracoes'].every(r => menu.includes(`url: "${r}"`)) && !menu.includes('url: "/diagnostico"') && config.includes('Diagnóstico do sistema') && config.includes('aba==="diagnostico"')],
 ['Painel não aparece no menu', !menu.includes('url: "/painel"')],
 ['Relatórios não aparecem como aba independente', !menu.includes('url: "/relatorios"')],
 ['Usuários não aparecem como aba independente', !menu.includes('url: "/usuarios"')],
 ['Ranking oferece relatórios', ranking.includes('Gerar relatório')],
 ['Top N preserva posições originais', ranking.includes('r.posicao<=limite')],
 ['Relatórios usam apenas elegíveis', ranking.includes('r.status==="Elegível" && r.posicao!==null')],
 ['Relatório do Ranking oferece CSV e PDF direto', ranking.includes('Exportar CSV') && ranking.includes('Baixar PDF') && !ranking.includes('window.print()')],
 ['PDF direto sem contadores desnecessários', !pdf.includes('PARTICIPANTES') && !pdf.includes('ELEGÍVEIS')],
 ['PDF divide Top 20 em páginas de 10 posições', pdf.includes('Math.ceil(dados.registros.length / 10)')],
 ['Configurações integram usuários e permissões operacionais',
    config.includes('Usuários e acessos') &&
    config.includes('import UsuariosOperacionais from "./UsuariosOperacionais"') &&
    config.includes('{aba==="usuarios"&&<UsuariosOperacionais/>}') &&
    usuarios.includes('usuario.permissoes.map') &&
    usuarios.includes('dados?.permissoesDisponiveis.map')
 ],
 ['Gestão operacional utiliza filiais autorizadas pelo servidor',
    usuarios.includes('const API = "/api/administracao/usuarios"') &&
    usuarios.includes('dados?.filiais.map') &&
    usuarios.includes('filiais.includes(f.id)') &&
    usuarios.includes('setFiliais(a=>alternar(a,f.id))') &&
    !usuarios.includes('localStorage')
 ],
 ['Consulta operacional utiliza sessão e API administrativa',
    usuarios.includes('await fetch(API,{') &&
    usuarios.includes('credentials:"same-origin"') &&
    usuarios.includes('cache:"no-store"') &&
    usuarios.includes('Array.isArray(d.usuarios)') &&
    usuarios.includes('Array.isArray(d.filiais)') &&
    usuarios.includes('Array.isArray(d.permissoesDisponiveis)')
 ],
 ['Cadastro utiliza POST com identidade e escopo autorizado',
    usuarios.includes('method:"POST"') &&
    usuarios.includes('nome,email,senha,filiais,permissoes') &&
    usuarios.includes('resposta.status===201') &&
    usuarios.includes('r.criado===true')
 ],
 ['Cadastro respeita autorização e bloqueios de envio',
    usuarios.includes('dados?.podeCriar===true') &&
    usuarios.includes('!enviando && !bloqueado') &&
    usuarios.includes('if(!podeEnviar || envio.current) return') &&
    usuarios.includes('disabled={!podeEnviar}')
 ],
 ['Senha inicial possui proteção na interface',
    usuarios.includes('type="password"') &&
    usuarios.includes('autoComplete="new-password"') &&
    usuarios.includes('senha.length<12') &&
    usuarios.includes('new TextEncoder().encode(senha).length>72') &&
    usuarios.includes('setSenha("")')
 ],
 ['Resultado incerto bloqueia repetição do cadastro',
    usuarios.includes('resposta.status>=500') &&
    usuarios.includes('resposta.status===409') &&
    usuarios.includes('resposta.status===422') &&
    usuarios.includes('setBloqueado(true)') &&
    usuarios.includes('Não repita antes da conferência administrativa')
 ],
 ['Detalhes somente leitura; edição individual exige autorização do servidor',
    usuarios.includes('usuario.permissoes.map') &&
    usuarios.includes('checked readOnly disabled') &&
    usuarios.includes('selecionarAutorizacao(u,dados?.autorizacoesEdicao)') &&
    usuarios.includes('disabled={!podeEditar(u)}') &&
    usuarios.includes('disabled={!podeEditar(usuario)}') &&
    usuarios.includes('<EditorUsuario')
 ],
 ['Importações preservam os seis modelos', importacoes.includes('modelos.map')],
 ['Pendências exportam lista filtrada em XLSX',
    pendencias.includes('const linhas: LinhaPendenciaExcel[] = faltantes.map') &&
    pendencias.includes('await exportarPendenciasXlsx(') &&
    pendencias.includes('Exportar Excel (.xlsx)') &&
    exportadorPendencias.includes('criarBufferPendenciasXlsx(') &&
    exportadorPendencias.includes('new ExcelJS.Workbook()') &&
    exportadorPendencias.includes('livro.xlsx.writeBuffer()') &&
    Boolean(pacote.dependencies && pacote.dependencies.exceljs)
 ],
 ['Design transversal está presente', css.includes('.cabecalho-premium') && css.includes('.mod-grid-estatisticas')],
 ['Rotas antigas encaminham para destinos novos', read('src/app/painel/page.tsx').includes('router.replace("/visao-geral")') && read('src/app/relatorios/page.tsx').includes('router.replace("/ranking")') && read('src/app/usuarios/page.tsx').includes('router.replace("/configuracoes#usuarios")')]
];
for (const [label, ok] of resultados) console.log(`${ok ? '✓' : '✗'} ${label}`);
const ok = resultados.filter(r => r[1]).length;
console.log(`\n${ok}/${resultados.length} verificações da interface aprovadas`);
if (ok !== resultados.length) process.exit(1);
