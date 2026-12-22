# EUL.03.05 — Roteiro de homologação integrada (PENDENTE)

Executar exclusivamente em instância descartável de PostgreSQL/Auth, com dados fictícios e configuração isolada. Não reutilizar credenciais, URLs, backups operacionais ou identidades reais. Não publicar em produção.

## Pré-condições
- Alinhar matriz de autorização por ação com Dhiogo e Euler. Nesta entrega, edição permite apenas nome, filiais ativas e permissões explicitamente delegáveis, de usuários comuns ativos no escopo integral do gestor. Sem autoedição ou edição de administradores.
- Preparar banco isolado conforme scripts existentes e validar identidade ativa, escopo e papel restrito. O script editar-usuario.sql exige banco denominado excelencia5_piloto: o nome sozinho não prova isolamento. Confirmar o host/instância descartável antes de executar qualquer SQL.
- Executar db/piloto/usuarios/testar-edicao-usuario.sql (45 verificações em transação com rollback). Confirmar ausência de modificações persistentes. Validar a concessão mínima de EXECUTE para edição apenas no ambiente isolado, mediante aprovação do responsável pelo backend. A concessão não faz parte desta entrega.
- Manter bloqueadas alteração de e-mail, reset de senha, desativação, reativação e exclusão. Manter senha operacional vigente; primeiro acesso 4→8 não está aprovado como contrato de segurança.

## Testes manuais integrados
1. Entrar como gestor fictício autorizado com acesso à filial A. Listar, pesquisar, filtrar por situação/filial/perfil e confirmar edição disponível apenas para usuário comum ativo dentro do escopo.
2. Editar nome, filiais autorizadas e permissões delegáveis. Salvar, recarregar página e confirmar dados persistidos e auditoria correspondente.
3. Tentar editar o próprio gestor, outro administrador, usuário inativo ou usuário que também pertence à filial B fora do escopo: botão indisponível e PATCH rejeitado mesmo se enviado diretamente.
4. Enviar PATCH diretamente solicitando filial B, permissão não possuída pelo gestor, alteração de e-mail/perfil/senha/situação ou campos extras: rejeição, sem alteração nem auditoria de sucesso.
5. Abrir duas sessões, editar o mesmo usuário na primeira e salvar na segunda com estado antigo: 409, sem sobrescrever; recarregar e revisar.
6. Revogar autorização ou desativar identidade do gestor fictício após abrir o editor: salvar deve falhar no servidor/banco. Repetir com a função SQL indisponível: edição indisponível.
7. Simular falha de conexão do backend, carregar novamente e assegurar feedback sem duplicar gravações. Confirmar que operações ainda não homologadas continuam indisponíveis.
8. Repetir regressão de cadastro e login na política vigente; somente testar primeiro acesso novo depois de aprovação expressa do contrato de segurança.

## Critério de encerramento
Registrar resultados de cada cenário, evidências, versão/commit, suíte SQL, auditoria, ausência de efeitos de rejeições e aprovação conjunta. Não considerar a homologação do protótipo EUL.02 ou a compilação EUL.03.04 evidência de integração com Auth/PostgreSQL. Em 22/12/2026 esta etapa permanece pendente.
