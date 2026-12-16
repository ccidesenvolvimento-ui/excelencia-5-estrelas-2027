# Matriz de compatibilidade

| Componente | Tratamento | Situacao |
|---|---|---|
| Identidades operacionais | Esquema privado proprio | Simulacao aprovada |
| Chaves estrangeiras | Preservar referencias | 11/11 em laboratorio |
| Resolvedor de identidade | Reaproveitar e adaptar | Testes locais aprovados |
| Auth nativo | Preservar objetos gerenciados | Pendente |
| auth.uid() | Preservar funcao nativa | Adaptacao pendente |
| Emissor | Configuracao vinculada ao projeto | Pendente |
| criar_usuario | Adaptar referencia operacional | Pendente |
| reservar_cadastro | Adaptar referencia operacional | Pendente |
| Validacoes do nome do banco | Adaptar sem remover protecoes | Pendente |
| Papeis PostgreSQL | Recriar com privilegios minimos | Pendente |
| Politicas RLS | Revisar e homologar | Pendente |
| SECURITY DEFINER | Revisar proprietarios e ACLs | Pendente |
| Gateways PostgreSQL | Adaptar conexoes TLS | Pendente |
| Login GoTrue | Integrar Supabase Auth | Pendente |
| Cadastro administrativo | Integrar servico Auth autorizado | Pendente |
| Edicao de usuarios | Integrar backend existente | Pendente |
| Alteracao de situacao | Finalizar integracao HTTP | Pendente |
| Alteracao de email | Implementar fluxo seguro | Pendente |
| Redefinicao de senha | Implementar fluxo seguro | Pendente |
| Sessoes antigas | Nao reutilizar | Planejado |
| Dominio e hospedagem | Preservar | Planejado |
| Backup externo | Providenciar copia autorizada | Pendente |
| Supabase CLI | Instalar ou localizar | Pendente |
| Pipeline colaborativa | Preparar CI para develop | Pendente |
