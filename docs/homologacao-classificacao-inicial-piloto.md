# Classificação inicial de colaboradores

Programa Excelência 5 Estrelas 2027

Data de consolidação: 09/12/2026.

## Escopo

Classificação inicial de colaboradores pendentes,
com competência inicial em janeiro de 2027.

Operações disponíveis no piloto:

- Revisão da classificação.
- Emissão de comprovante assinado.
- Confirmação transacional.
- Conciliação de resultado indeterminado.
- Encerramento de operação sem confirmação.

A reclassificação histórica não integra esta liberação.

## Evidências de homologação

- 14 suítes Node aprovadas.
- 320 validações Node na regressão da classificação.
- 13 testes SQL de proteção transacional da filial.
- 12 testes SQL de isolamento entre filiais.
- 26 testes HTTP reais.
- 13 testes visuais integrados.
- Build Node isolado aprovado.
- Confirmação real com COMMIT.
- Concorrência com uma única confirmação.
- Recuperação após perda deliberada da resposta.
- Unicidade de histórico e auditoria.
- Limpeza e preservação do estado operacional.

Os resultados referem-se ao ambiente de laboratório
e aos cenários efetivamente executados.

## Instalação

O instalador consolidado encontra-se em:

`db/piloto/rh0034/instalar-classificacao-inicial.sql`

Restrito ao banco `excelencia5_piloto`.

A instalação requer:

- Ambiente piloto previamente configurado.
- Role confirmadora existente.
- Ausência das estruturas da classificação inicial.
- Backup verificável.
- Janela de manutenção autorizada.
- Conferência de ACLs antes e depois.
- Validação das dependências do banco.

Não executar em banco corporativo.

O instalador não cria colaboradores ou filiais de teste
e não concede permissões administrativas a usuários.

As versões SQL candidatas anteriores são registros
de desenvolvimento e não devem ser instaladas
alternativamente ao instalador consolidado.

## Controle de acesso

A confirmação requer administrador ativo,
acesso à filial e permissões RH0034:Visualizar
e RH0034:Editar.

A referência deve estar vinculada ao usuário,
colaborador, filial, operação e decisão revisada.

A confirmação não permite reenvio automático
em caso de resultado indeterminado.

As funções vinculadas são a fronteira de execução
autorizada no PostgreSQL.

## Configuração operacional

A funcionalidade permanece bloqueada até instalação
validada, autorização expressa e configuração do
ambiente piloto.

As flags, credenciais e chaves de assinatura devem
ser configuradas exclusivamente no servidor.

A chave de assinatura deve ser gerada de forma
criptograficamente segura e protegida.

Sua estabilidade é necessária durante o período
de recuperação das operações emitidas.

Não publicar credenciais no GitHub, navegador,
logs ou evidências.

## Limitações conhecidas

- Reclassificação histórica não liberada.
- Recuperação após fechamento da aba não homologada.
- Botão de encerramento ainda não homologado visualmente.
- Transferência entre filiais validada na camada SQL,
  não em um fluxo HTTP completo de transferência.
- Expiração validada em testes de código, sem teste HTTP
  integrado específico de expiração.
- Recuperação de referência vinculada à filial anterior
  exige tratamento administrativo controlado.
- A regra de prioridade de classificação ainda requer
  validação definitiva do responsável de negócio.
- A validade do comprovante é verificada na aplicação;
  a camada SQL recebe os identificadores vinculados.
- O instalador consolidado não equivale à autorização
  de instalação corporativa.
- Não utilizar a limpeza de dados fictícios como
  procedimento de desinstalação operacional.

## Critérios para liberação aos usuários

- Publicação do código e GitHub Actions aprovados.
- Instalação controlada no ambiente piloto.
- Configuração segura do servidor.
- Usuários e permissões previamente autorizados.
- Procedimento de recuperação administrativa definido.
- Verificação dos demais módulos prioritários.
- Registro dos resultados da homologação assistida.

## Próximas frentes

Priorizar a integração funcional do RH0034,
a importação e confirmação de notas,
o ranking, os relatórios e as permissões.

Janela planejada de testes com usuários:
10 a 15 de dezembro de 2026.

Entrada em uso prevista:
início de janeiro de 2027, condicionada
à aprovação das funcionalidades necessárias.
