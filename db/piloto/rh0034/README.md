# RH0034 - Estrutura candidata do piloto

Referencias tecnicas extraidas da estrutura homologada
no PostgreSQL isolado.

## Arquivos

- estrutura-privada.sql.txt:
  estrutura privada extraida por pg_dump, sem dados.

- restricoes-importacoes.sql.txt:
  restricao e indice unico da tabela importacoes.

- restricoes-execucao.sql.txt:
  restricoes dos caminhos de confirmacao.

## Estado

Candidata para consolidacao e revisao.

Estes arquivos nao constituem uma migracao automatica.
Nao devem ser executados diretamente.

## Dependencias

- PostgreSQL do piloto.
- Schema operacional previamente instalado.
- Identidade operacional e autorizacao por filial.
- Papel restrito de confirmacao.
- Login dedicado provisionado separadamente.
- TLS e credenciais configurados fora do repositorio.

## Seguranca

Nenhuma senha, chave HMAC ou certificado privado deve
ser versionado.

A estrutura privada contem funcoes SECURITY DEFINER.
Proprietarios, permissoes e search_path devem ser
preservados e validados antes de qualquer instalacao.

A funcao interna de importacao nao pode ser executada
diretamente pelo papel confirmador.

A importacao deve passar pelo controle atomico e
registro de conciliacao.

## Homologacao

Importacao pelo navegador comprovada no piloto.

Conciliacao visual simulada aprovada.

Expiracao visual e sincronizacao entre abas aprovadas.

Permanecem pendentes:

- Instalador reproduzivel em banco descartavel.
- Regressao SQL automatizada da estrutura candidata.
- Perda real de resposta durante COMMIT.
- Concorrencia real entre confirmacoes HTTP.
- Correcao do encerramento da janela temporaria.
- Revisao final antes de qualquer liberacao corporativa.

Nenhum deploy ou aplicacao corporativa autorizado.

## Reconstrucao estrutural - 08/12/2026

Etapa 14.3.16.2.3.4 aprovada.

A estrutura foi reconstruida em PostgreSQL independente,
sem rede, sem portas publicadas e sem dados operacionais.

Resultados:

- 7/7 validacoes estruturais aprovadas.
- 9/9 evidencias verificadas.
- Quatro funcoes privadas reconstruidas.
- RLS habilitada.
- Indice unico e restricao SHA256 reinstalados.
- Funcao interna e RPC legada bloqueadas.
- Funcoes autorizadas preservadas.
- Nenhum dado operacional copiado.
- Seis tabelas originais preservadas.
- Container descartavel encerrado.

As dependencias de papeis foram resolvidas mediante
provisionamento sem login, senhas ou privilegios elevados.

Regressoes anteriores:

- 28/28 testes criptograficos.
- 7/7 suites de regressao funcional.
- 24/24 arquivos da suite integrada de ranking.
- Conciliacao visual simulada aprovada.
- Expiracao visual e sincronizacao entre abas aprovadas.

A reconstrucao estrutural foi concluida, mas nao equivale
a um instalador integral a partir do zero.

A base utilizada foi uma copia somente estrutural do
piloto. Nao foram reproduzidas todas as permissoes,
associacoes de papeis ou credenciais operacionais.

Permanecem pendentes a regressao SQL funcional automatizada,
a reproducao integral das dependencias de infraestrutura
e a revisao de seguranca para liberacao corporativa.

Os gateways de homologacao intermediarios nao autorizam
caminhos alternativos de gravacao. O fluxo persistente
deve utilizar a funcao privada com registro de conciliacao.

Gravacao RH0034 permanece bloqueada no piloto ativo.
Nenhuma liberacao corporativa autorizada.
