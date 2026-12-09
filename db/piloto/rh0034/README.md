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


## Classificacao inicial - 08/12/2026

Implementacao homologada em laboratorio isolado,
com Auth real, PostgreSQL e Next.js.

### Componentes SQL selecionados

Ordem utilizada nas homologacoes:

1. executor-classificacao-identificada.sql.txt
2. bloqueio-classificacao-piloto.sql.txt
3. confirmacao-classificacao-identificada.sql.txt
4. conciliacao-classificacao-piloto.sql.txt

A correspondencia destes componentes com a instalacao
temporaria homologada foi verificada por conteudo.

Estes quatro arquivos nao constituem, isoladamente,
um instalador operacional completo. Dependem das
estruturas, papeis, controles de identidade e ACLs
previamente provisionados no laboratorio.

A instalacao temporaria incluiu concessoes especificas
de EXECUTE e registros ficticios de teste.

Nenhum registro ficticio deve integrar uma instalacao
operacional.

### Versoes intermediarias

Os arquivos abaixo representam etapas anteriores
e nao devem ser instalados juntamente com a versao
identificada:

- classificacao-inicial-candidata.sql.txt
- classificacao-inicial-restrita.sql.txt
- confirmacao-classificacao-piloto.sql.txt
- executor-classificacao-piloto.sql.txt

Mantidos temporariamente para rastreabilidade tecnica.

### Resultados de homologacao

- 143/143 validacoes Node.
- 10/10 testes reais de Auth e PostgreSQL.
- 15/15 testes HTTP integrados.
- 13/13 testes visuais com navegador automatizado.
- COMMIT real confirmado.
- Perda de resposta apos COMMIT simulada.
- Recuperacao da referencia apos recarregamento.
- Conciliacao independente pela interface.
- Cadastro, historico e auditoria sem duplicidades.
- Estado operacional preservado apos limpeza.

### Restricoes

- Somente classificacao inicial.
- Competencia inicial: janeiro de 2027.
- Administrador ativo e autorizacao por filial.
- Permissoes RH0034:Visualizar e RH0034:Editar.
- Validacao transacional do estado cadastral.
- Sem gravacao direta pelo navegador.
- Sem reenvio automatico.
- Ausencia na conciliacao nao comprova falha.
- Reclassificacao temporal continua bloqueada.

### Pendencias antes da liberacao operacional

- Validar renderizacao definitiva nos dois modos.
- Validar confirmacao normal pela interface.
- Resolver operacoes definitivamente recusadas.
- Validar isolamento entre duas filiais distintas.
- Consolidar instalador sem fixtures.
- Validar conflitos com importacoes de notas e RH0034.
- Preparar provisionamento e reversao operacional.
- Executar GitHub Actions apos publicacao.

A referencia local usa sessionStorage e nao possui
garantia de recuperacao apos fechamento definitivo
da aba.

Nenhuma liberacao corporativa autorizada.
As flags de gravacao permanecem desativadas.


### Separacao dos builds

Build Node e exportacao GitHub Pages validados
localmente em ambientes isolados.

A exportacao demonstrativa utiliza:

  bash scripts/build-github-pages.sh

O script exige NEXT_PUBLIC_DEPLOY_TARGET=github-pages,
prepara uma copia temporaria sem rotas API e proxy,
executa o build Webpack e valida a saida estatica.

Os componentes operacionais do repositorio permanecem
intactos. As variaveis privadas de ambiente nao sao
herdadas pelo processo de build demonstrativo.

Os workflows github-pages.yml e validar-pr.yml
utilizam o script de exportacao.

A execucao remota dos workflows permanece pendente.

A aprovacao do build demonstrativo nao autoriza
gravacao operacional ou liberacao corporativa.
