# Homologacao de Seguranca no piloto 2027

## Estado em 10/12/2026

Backend de Seguranca homologado no banco piloto
com colaboradores e arquivos ficticios.

## Resultados

- Processamento XLSX: 23 testes.
- Fechamento e autorizacao: 21 testes.
- Vinculo criptografico: 36 testes.
- Preparacao persistente: 16 testes SQL.
- Gateway operacional: 20 testes.
- Duas fontes confirmadas e conciliadas.
- Duas preparacoes consumidas.
- Uma competencia encerrada.
- Quatro notas de Seguranca persistidas.
- Nove notas anteriores preservadas.
- Uma advertencia ficticia registrada.
- Score ponderado do motorista CI50C: 93,75.

## Controles

- Autorizacao setorial.
- Escopo de empresa e filial.
- Competencia de 2027.
- HMAC exclusivo de Seguranca.
- Expiracao de quinze minutos.
- Consumo transacional da preparacao.
- Conciliacao sem reenvio automatico.
- RLS nas tabelas privadas.
- Funcoes internas sem EXECUTE da aplicacao.
- Conexoes PostgreSQL com TLS.

## Limites da homologacao

A homologacao nao autoriza utilizacao corporativa.

A confirmacao HTTP permanece desabilitada.

Ainda sao necessarios:

- Integracao HTTP autenticada e interface operacional.
- Recuperacao segura do comprovante entre requisicoes.
- Validacao pela consulta real do ranking.
- Testes concorrentes com conexoes independentes.
- Teste especifico de penalizacoes preexistentes.
- Recuperacao de resultado indeterminado no COMMIT.
- Validacao de ferias, desligamentos e transferencias.
- Limites de descompactacao XLSX.
- Homologacao com usuarios e regulamento definitivo.

Nenhuma credencial, chave operacional ou comprovante
autentico deve ser inclu (ou armazenado) no repositorio.

Os scripts SQL desta pasta sao destinados ao piloto.
Nao devem ser executados automaticamente em producao.
