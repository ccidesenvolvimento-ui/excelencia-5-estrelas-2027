# EUL.03.02 — Consulta e edição individual

Base EUL.03.01: 44069a962a14892015a56a94ec85241ad112b079.

- Preservados filtros, listagem, status e cadastro existente. Botão Editar por linha e Editar usuário nos detalhes, habilitados exclusivamente pela autorização individual recebida via GET.
- Editor de nome, filiais e permissões montado na interface original. Revisão e confirmação; resultado HTTP 200 consistente confirma, 409 exige releitura, 400/403 recusam e resultado incerto bloqueia repetição no formulário. Fechamento atualiza a consulta.
- PATCH revalida sessão e consulta novamente escopo e capacidade antes de invocar o gateway. O banco mantém verificação final transacional, controle de concorrência e auditoria originais. Nenhum privilégio de EXECUTE foi concedido.
- Cadastro preserva senha mínima de 12 caracteres e requisitos existentes; nenhuma alteração de Auth, situação, e-mail, exclusão ou senha.
- 131/131 testes em Node nativo (contrato, autorização, GET/PATCH isolados, gateway simulado, filtros e adaptador UI). Testes HTTP executam funções originais com dependências simuladas e remoção nativa de tipos; não são requisições ao banco ou ao Next em execução. Build/typecheck e SQL com banco descartável pendentes.

Status: integração preparada em código e validada com testes isolados. Não houve merge, deploy ou acesso a banco real.
