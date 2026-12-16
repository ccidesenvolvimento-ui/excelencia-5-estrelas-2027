# Migracao para Supabase Cloud

## Programa Excelencia 5 Estrelas 2027

Data de referencia: 16/12/2026.
Responsavel pela migracao: Dhiogo.
Responsavel pela frente de interfaces: Euler.

## 1. Objetivo

Transferir o banco operacional e a autenticacao
para o Supabase Cloud, preservando os dados,
as regras de negocio, a auditoria e os acessos.

A aplicacao Next.js permanecera hospedada
no servidor Ubuntu existente.

O dominio oficial permanecera:

https://excelencia.decamservice.com

Nao faz parte do escopo contratar Vercel,
alterar o dominio ou migrar outros sistemas.

## 2. Base colaborativa

Commit-base:

b89731c3a094cc64e45851645289a670d363c6c8

Branches:

- develop: integracao colaborativa.
- feat/migracao-supabase: backend e infraestrutura.
- feat/euler-gestao-usuarios-ui: interfaces.

Nenhum merge ou deploy automatico esta autorizado
por este documento.

## 3. Inventario operacional

Inventario de referencia:

- PostgreSQL 16.15.
- 24 tabelas operacionais.
- 23 tabelas com RLS habilitado.
- 56 politicas RLS.
- 36 funcoes SECURITY DEFINER catalogadas.
- 11 chaves estrangeiras para a identidade operacional.
- 8 funcoes instaladas com validacao do nome do banco.
- 6 associacoes entre papeis internos.
- 119 arquivos com referencias de compatibilidade,
  incluindo testes e implementacoes historicas.
- 6 migracoes Supabase historicas identificadas.
- 8 perfis e 8 contas Auth.
- 3 administradores ativos.

Os numeros representam o inventario desta etapa,
nao uma especificacao imutavel.

## 4. Preservacao das identidades

A tabela auth.users do banco operacional atual
e um registro auxiliar de identificadores.

Ela nao representa a tabela de contas do GoTrue.

Na arquitetura de destino, a proposta validada
estruturalmente em laboratorio e:

excelencia_operacional_privado.identidades

A tabela preservara os UUIDs operacionais.

As referencias existentes deverao apontar
para essa identidade operacional privada.

O esquema auth do Supabase Cloud permanecera
sob gerenciamento do servico de autenticacao.

Nao sobrescrever auth.users ou auth.uid()
do Supabase Cloud com os objetos locais.

A separacao de identidades foi simulada em laboratorio,
preservando as 11 chaves estrangeiras existentes.

A simulacao foi revertida integralmente.

## 5. Resolucao da identidade

Fluxo pretendido:

1. Validar a sessao Auth no servidor Next.js.
2. Identificar o emissor autorizado e o UUID Auth.
3. Resolver a identidade operacional correspondente.
4. Confirmar que o vinculo e o perfil estao ativos.
5. Obter as permissoes e filiais autorizadas.
6. Executar a operacao com papel restrito.
7. Registrar a identidade operacional na auditoria.

O resolvedor existente foi validado em laboratorio:

- Sete identidades resolvidas corretamente.
- Identidade desconhecida recusada.
- Emissor desconhecido recusado.
- Perfil inativo recusado.
- Vinculo inativo recusado.
- Acesso direto aos vinculos bloqueado.
- Execucao restrita aprovada.

O emissor definitivo sera estabelecido depois
da criacao e verificacao do projeto Cloud.

A funcao auth.uid() nativa do Supabase
nao sera alterada.

As funcoes e politicas existentes que dependem
da identidade operacional deverao utilizar um
mecanismo explicito de identidade operacional.

Nao confiar em UUID, emissor, perfil administrativo
ou permissoes fornecidos pelo navegador.

O contexto operacional devera ser estabelecido
pelo backend apos validacao da sessao.

Nenhuma substituicao global e indiscriminada
de auth.uid() sera realizada.

## 6. Seguranca do banco

Preservar e revalidar:

- Row Level Security.
- Escopo por filial.
- Permissoes individuais.
- Papeis PostgreSQL restritos.
- Associacoes entre papeis.
- Propriedade de funcoes.
- Privilegios EXECUTE.
- Restricoes de integridade.
- Auditoria.
- Isolamento das gravacoes administrativas.

As funcoes SECURITY DEFINER deverao ser revisadas
individualmente quanto a propriedade, privilegios,
search_path e autorizacao efetiva.

Nao utilizar um papel superusuario como identidade
padrao de execucao da aplicacao.

Nao conceder privilegios amplos apenas
para solucionar erros de permissao.

Os esquemas privados nao deverao ser expostos
pela Data API.

A necessidade da Data API sera avaliada.
Por padrao, manter acesso direto pelo navegador
desabilitado enquanto nao houver contrato aprovado.

Os papeis existentes serao recriados apenas
apos validacao de compatibilidade com o Cloud.

As credenciais tecnicas serao novas e independentes.

## 7. Autenticacao

Preservar os vinculos entre contas Auth
e identidades operacionais.

Avaliar a compatibilidade dos UUIDs e hashes
de senha utilizando o procedimento suportado
pelo Supabase.

Caso a preservacao das senhas nao seja viavel,
adotar redefinicao segura e individual.

Sessoes, refresh tokens e credenciais administrativas
locais nao serao reutilizados indiscriminadamente.

A mudanca definitiva exigira nova autenticacao.

Validar emissor, audiencia, expiracao,
identidade e estado da sessao.

Nao utilizar user_metadata como fonte de autorizacao.

Chaves secretas, senhas e tokens privilegiados
nao poderao aparecer em variaveis NEXT_PUBLIC,
no GitHub, nos logs ou nos bundles frontend.

## 8. Ordem de migracao

MIG.02:
Criar e verificar projeto corporativo Supabase Cloud.

MIG.03:
Preparar estrutura operacional adaptada,
transferir dados e verificar integridade.

MIG.04:
Migrar contas e reconciliar identidades.

MIG.05:
Adaptar conexoes, autenticacao e gateways Next.js.

MIG.06:
Validar seguranca, RLS, papeis e operacoes.

MIG.07:
Homologar o sistema integrado.

MIG.08:
Executar publicacao controlada com rollback.

MIG.09:
Avaliar desativacao exclusiva dos componentes
locais substituidos, apos periodo de estabilidade.

A ordem tecnica podera ser ajustada quando
as dependencias entre dados e autenticacao exigirem.

## 9. Criterios de integridade

Antes da publicacao:

- Contagens e conteudo dos dados reconciliados.
- Identificadores operacionais preservados.
- Nenhuma referencia orfa.
- Chaves estrangeiras validas.
- Contas Auth reconciliadas.
- Permissoes e filiais preservadas.
- Login real validado.
- Usuarios inativos bloqueados.
- Isolamento entre filiais comprovado.
- Operacoes administrativas auditadas.
- Importacoes e confirmacoes homologadas.
- Testes de concorrencia e atomicidade aprovados.
- Backup externo autorizado disponivel.
- Procedimento de rollback testado.

## 10. Transicao e rollback

Manter a aplicacao oficial atual durante
o desenvolvimento e a homologacao.

Nao alterar o tunnel Cloudflare compartilhado.

Nao interromper os bancos locais durante
a fase preparatoria.

Na transicao definitiva, estabelecer janela
controlada de gravacoes e realizar sincronizacao final.

Nao permitir gravacoes concorrentes independentes
nos dois ambientes durante a transicao.

O rollback devera considerar todas as gravacoes
realizadas apos a mudanca de ambiente.

Os componentes locais permanecerao preservados
ate autorizacao explicita para desativacao.

## 11. Evidencias e limitacoes

MIG.01.1:
Backups iniciais verificados.

MIG.01.2:
Restauracao completa dos dois bancos em laboratorio.

MIG.01.3.1:
Backups atualizados, incluindo o novo administrador,
e inventario de compatibilidade.

MIG.01.3.2:
Separacao estrutural simulada com rollback.

MIG.01.3.3:
Resolvedor existente validado localmente.

A restauracao inicial contem sete usuarios.

Os backups atualizados contemplam oito usuarios,
mas ainda exigem restauracao e reconciliacao final.

A restauracao inicial nao reproduziu integralmente
os atributos e associacoes dos papeis originais.

A compatibilidade com o PostgreSQL gerenciado
e com o Auth real ainda nao foi demonstrada.

O primeiro login do novo administrador
permanece pendente de confirmacao.

## 12. Desenvolvimento colaborativo

Dhiogo:

- Migracao e infraestrutura.
- Banco de dados e autenticacao.
- Autorizacao e seguranca.
- Contratos HTTP e persistencia.
- Integracao e publicacao controlada.

Euler:

- Interfaces administrativas.
- Pesquisa e filtros.
- Experiencia de gestao de usuarios.
- Pendencias e ajustes de notas.
- Relatorios e refinamentos visuais.
- Testes isolados com dados ficticios.

Contratos compartilhados deverao ser alinhados.

Nenhum teste destrutivo sera realizado
na aplicacao oficial.
