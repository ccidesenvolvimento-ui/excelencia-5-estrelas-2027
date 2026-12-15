# Gestao definitiva de usuarios

Data: 15/12/2026.
Etapa: 15.11.31.

## Objetivo

Disponibilizar administracao completa de usuarios
em Configuracoes > Usuarios e acessos.

## Operacoes previstas

- Consultar usuarios.
- Criar contas.
- Editar nome e e-mail.
- Alterar filiais e permissoes.
- Alterar perfil de acesso.
- Redefinir senha.
- Desativar.
- Reativar.
- Excluir logicamente.
- Consultar historico administrativo.

## Autorizacao

Toda operacao de escrita exige sessao valida,
administrador ativo e permissoes:

- Configuracoes:Visualizar
- Configuracoes:Editar

Os nomes efetivos das permissoes devem preservar
a acentuacao utilizada pelo sistema existente.

A autorizacao deve ser revalidada no banco.

O administrador somente pode administrar usuarios
integralmente contidos no seu escopo de filiais.

As novas filiais devem estar ativas e autorizadas.

Nenhuma permissao pode ser delegada se o
administrador responsavel nao a possuir.

A lista de permissoes delegaveis deve ser explicita.

## Primeira entrega: edicao operacional

Campos permitidos:

- Nome.
- Filiais.
- Permissoes individuais.

A identidade operacional e o identificador Auth
devem permanecer imutaveis.

A primeira implementacao deve atuar sobre usuarios
comuns, sem permitir elevacao para administrador.

A administracao de outros administradores sera
implementada com protecoes especificas.

Nenhuma alteracao de email ou senha deve ocorrer
pela rotina de edicao operacional.

As alteracoes devem ser atomicas e auditadas.

Deve existir controle de concorrencia para impedir
sobrescrita silenciosa de alteracoes simultaneas.

## Segunda entrega: estado da conta

Estados:

- Ativo.
- Inativo.
- Excluido logicamente.

Desativacao deve bloquear acesso operacional.

Reativacao exige nova verificacao de autorizacao,
identidade, filiais e permissoes.

Exclusao logica deve manter o historico de auditoria.

O estado excluido deve ser distinguivel do inativo.

Nenhuma exclusao fisica de perfis ou identidades
sera disponibilizada pela interface padrao.

Contas excluidas nao devem reaparecer por uma
simples reativacao.

## Protecao administrativa

Impedir autoexclusao e autodesativacao.

Impedir remocao das proprias permissoes essenciais
pela interface de administracao.

Preservar pelo menos um administrador efetivamente
capaz de administrar o sistema.

Nao basta contar perfis com administrador=true:
tambem devem ser considerados estado ativo,
identidade valida, filiais e permissoes de gestao.

Operacoes que reduzam administradores devem
ser protegidas contra concorrencia.

## Autenticacao

Alteracoes de email e senha pertencem ao servico
de autenticacao.

Nenhuma credencial administrativa do Auth deve ser
exposta ao navegador.

Nao persistir senhas em auditoria, logs ou tabelas
de solicitacoes.

Desativacao e exclusao devem bloquear imediatamente
a autorizacao operacional e tratar a revogacao
das sessoes de autenticacao.

Tokens emitidos anteriormente nao podem ser
considerados automaticamente revogados.

Operacoes distribuidas exigem reconciliacao
quando o resultado for incerto.

## Banco de dados

Manter RLS e papeis restritos.

Funcoes administrativas devem permanecer em
esquema privado e com search_path controlado.

Nao conceder acesso direto de escrita ao gateway.

Nao conceder privilegios de administracao
a PUBLIC, anon ou authenticated.

As novas funcoes devem possuir proprietario
restrito, sem SUPERUSER ou BYPASSRLS.

Cada alteracao deve registrar:

- Administrador responsavel.
- Identificador do usuario afetado.
- Operacao realizada.
- Estado anterior.
- Estado posterior.
- Data e hora.

## Interface

Manter a aba Usuarios e acessos em Configuracoes.

Disponibilizar busca, filtro de estado e menu
de acoes individuais.

As acoes devem respeitar a autorizacao efetiva.

Operacoes destrutivas exigem confirmacao.

## Homologacao

Desenvolvimento em branch independente.

Migracoes e testes de escrita somente em
banco descartavel e isolado inicialmente.

Nao alterar bancos operacionais durante
o desenvolvimento.

A publicacao exige validacao automatizada,
homologacao funcional, reversao preparada
e autorizacao expressa.
