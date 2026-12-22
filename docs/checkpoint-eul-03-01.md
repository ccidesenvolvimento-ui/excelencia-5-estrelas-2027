# EUL.03.01 — Autorizações individuais

Base: checkpoint EUL.02 67047991bb575de149828ecbdc27ac46c9e69079.

## Contrato
- GET /api/administracao/usuarios devolve autorizacoesEdicao: lista de objetos {usuarioId, filiais, permissoes}, calculada no servidor sobre o contexto da sessão, a consulta do gateway e o EXECUTE efetivamente disponível para o papel restrito. Ausência de capacidade implica bloqueio, inclusive sem flag ou sem função disponível. O booleano podeEditar não é autorização.
- Alvo deve ser usuário comum, ativo, distinto do gestor, integralmente no escopo atual de filiais ativas e permissões delegáveis já possuídas pelo gestor. Ações de e-mail, senha, estado e exclusão não são abrangidas.
- O PATCH existente ainda revalida sessão, formato e identidade. A função SQL já exige gestor ativo com Visualizar + Editar, identidade vinculada, alvo elegível, escopo atual e novo, concorrência e auditoria. A etapa 03.02 aplica também a capacidade individual na API e monta o editor.
- A capacidade exibida não é credencial e não substitui as verificações transacionais do banco.
- A função SQL tem EXECUTE revogado no script de instalação original. Não foi concedido acesso, nem modificado qualquer banco; concessão somente durante homologação descartável alinhada.

## Validação
Node nativo: 72/72 testes de capacidades, validação de contrato e gateway simulado. Banco não executado; sem build/typecheck integral nesta etapa. Nenhuma credencial, migração, feature flag operacional, merge ou deploy alterados.
