# Perfil de compilação operacional — Excelência 2027

## Finalidade

Padronizar a compilação da aplicação piloto, evitando
regressões causadas pela ausência de variáveis públicas.

## Compilação

Executar em uma cópia isolada do código:

    bash scripts/build-piloto-operacional.sh

Não executar sobre o diretório da aplicação em funcionamento.

## Variáveis públicas obrigatórias

- NEXT_PUBLIC_EXCELENCIA_LOGIN_PILOTO_ENABLED=true
- NEXT_PUBLIC_EXCELENCIA_RANKING_EFETIVO_ENABLED=true
- NEXT_PUBLIC_EXCELENCIA_INDICADORES_ENABLED=true
- NEXT_PUBLIC_EXCELENCIA_RH0034_PILOTO_ENABLED=true

O Next.js incorpora essas variáveis durante a compilação.
Configurá-las somente durante a execução não é suficiente.

## Segurança

O script de compilação não utiliza credenciais operacionais
e não inicia a aplicação.

As flags de gravação permanecem desabilitadas no build.
O ambiente de execução possui configuração independente.

O perfil de compilação não autoriza publicação, gravação,
alteração de permissões ou acesso ao banco corporativo.

## Validação obrigatória antes da ativação

- Compilação e TypeScript aprovados.
- Login real pelo formulário em navegador.
- Sessão autenticada e destino autorizado.
- Navegação nas páginas operacionais.
- Ausência de modo demonstrativo.
- Validação das rotas protegidas.
- Preservação do estado operacional.
- Plano de reversão para último build funcional.

## Evolução de desempenho

Em 10/12/2026, foi homologada localmente uma política
restrita de cache para JavaScript e CSS versionados.

A validação pública apresentou HTTP 403.
O proxy original foi restaurado automaticamente.

A ativação do cache fica pendente de investigação específica,
sem bloquear a entrega funcional do piloto.

A otimização das consultas de sessão durante a navegação
também permanece como melhoria futura.

## Padrão de interface

Operações pontuais de cadastro, edição, classificação,
configuração e confirmação devem utilizar modais
centralizados, responsivos e consistentes com o RH0034.
