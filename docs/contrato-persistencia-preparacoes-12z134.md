# Persistencia de preparacoes de notas — 12Z.13.4

Status: prototipo para homologacao; nao autorizado
para producao.

## Objetivo

Preservar no PostgreSQL a identidade confiavel de
cada preparacao e impedir sua confirmacao repetida.

## Identidade da preparacao

Cada preparacao deve estar associada a:

- Identificador aleatorio de 128 bits, hexadecimal.
- Usuario autenticado (UUID).
- Pilar e nome do arquivo XLSX.
- SHA-256 dos bytes originais.
- Resumo canonico dos registros.
- Assinatura HMAC produzida pelo servidor.
- Quantidade de registros.
- Emissao e expiracao, com TTL maximo de 5 minutos.

O identificador corresponde ao campo `identificador`
do envelope temporal existente.

## Fluxo pretendido

1. Autenticar e autorizar a preparacao.
2. Processar o XLSX no servidor e validar o lote.
3. Gerar o vinculo HMAC e o envelope temporal.
4. Preservar o vinculo no armazenamento confiavel.
5. No reenvio, validar sessao, envelope e XLSX.
6. Revalidar autorizacao atual, filial, historico,
   duplicidades e regras do lote.
7. Em uma unica transacao PostgreSQL, validar e
   consumir a preparacao, inserir as notas e auditoria.
8. Em caso de falha, reverter consumo e gravacoes.

## Restricoes de seguranca

- Nenhuma permissao direta de escrita para o cliente.
- Nenhum GRANT de EXECUTE para a RPC de confirmacao.
- HMAC deve ser verificado no servidor antes de usar
  os metadados da preparacao.
- SHA-256 isolado nao comprova a origem dos registros.
- O navegador nao fornece registros considerados
  confiaveis para gravacao.
- Revalidar autorizacao dentro da transacao.
- Consumo unico nao pode depender da memoria Node.
- Evitar expor assinatura, registros e dados internos.
- O registro de consumo deve compartilhar transacao
  com a confirmacao das notas.
- A expiracao deve ser conferida no banco no consumo.

## Lacunas ainda nao resolvidas

- Criar uma migration final, apos homologacao.
- Definir a API interna autorizada de persistencia.
- Definir como o servidor autenticado acessa a tabela.
- Integrar o consumo na RPC sem abrir sua execucao.
- Verificar revogacao de permissoes e escopo no consumo.
- Testar concorrencia sobre a estrutura definitiva.
- Definir retencao e limpeza segura de preparacoes.
- Homologar transacao atomica com notas e auditoria.

O prototipo SQL da etapa 12Z.13.4.1 usa `ROLLBACK`,
nao cria tabela persistente e nao autoriza gravacao.
