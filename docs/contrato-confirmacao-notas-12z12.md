# Contrato de confirmacao de notas - 12Z.12

Status: proposta tecnica, nao homologada.

## 1. Objetivo

Garantir que somente registros derivados de uma
planilha XLSX autentica, validada e autorizada
possam futuramente ser confirmados.

## 2. Situacao atual

- Preparacao HTTP implementada.
- Integridade HMAC verificada no servidor.
- Preparacao permanece somente leitura.
- Cobertura global depende da transacao.
- RPC SQL possui validacoes e controle de concorrencia.
- Confirmacao HTTP retorna 403.
- RPC sem EXECUTE para anon e authenticated.

## 3. Lacuna identificada

A RPC recebe tipo, registros, nome e SHA-256.

O SHA-256 e validado sintaticamente, mas a RPC
nao comprova sua correspondencia com os bytes
originais nem com a preparacao HMAC.

Nenhum registro fornecido pelo cliente deve ser
considerado confiavel apenas por conter um hash.

## 4. Requisitos obrigatorios

1. Autenticacao real do usuario.
2. Autorizacao atual para importar o pilar.
3. Vinculo entre usuario, arquivo, pilar e registros.
4. Comprovacao de origem do lote no servidor.
5. Revalidacao da filial e categoria historica.
6. Verificacao global de notas existentes.
7. Protecao contra concorrencia e repeticao.
8. Transacao atomica.
9. Auditoria de todas as inclusoes.
10. Falha segura em qualquer inconsistencia.

## 5. Fronteiras de confianca

O navegador nao pode decidir:

- Se o lote esta autorizado.
- Se a integridade foi comprovada.
- Se existem notas conflitantes.
- Se a gravacao pode acontecer.

Essas decisoes devem permanecer no servidor
e na transacao PostgreSQL.

## 6. Estrategia proposta

Avaliar um fluxo em que o servidor recebe
novamente o XLSX ou recupera um lote preparado
de armazenamento confiavel.

A origem, identidade e integridade dos registros
devem ser verificadas antes da chamada de escrita.

A RPC deve manter as verificacoes transacionais
de permissoes, escopo, historico e concorrencia.

Nao conceder EXECUTE nem implementar um caminho
de escrita antes da homologacao dessas garantias.

## 7. Testes de aceitacao futuros

- Arquivo modificado rejeitado.
- Registros adulterados rejeitados.
- Outro usuario rejeitado.
- Permissao revogada rejeitada.
- Pilar alterado rejeitado.
- Filial fora do escopo rejeitada.
- Categoria historica divergente rejeitada.
- Nota existente rejeitada.
- Confirmacao repetida rejeitada.
- Concorrencia sem sobrescrita.
- Falha parcial com rollback completo.
- Ausencia de chave resulta em bloqueio.
- Ausencia de preparacao confiavel resulta em bloqueio.

## 8. Restricoes desta etapa

- Sem GRANT de EXECUTE.
- Sem habilitar confirmacao HTTP.
- Sem merge ou deploy.
- Sem banco corporativo.
- Testes apenas com fixtures e ambiente isolado.

## 9. Criterio para avancar

A proxima implementacao deve definir como
o servidor preservara ou reconstruira o lote
confiavel e como verificara sua integridade.

Este documento nao autoriza gravacao.
