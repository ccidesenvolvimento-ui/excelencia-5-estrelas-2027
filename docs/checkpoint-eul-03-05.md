# EUL.03.05 — Homologação integrada isolada

**Data:** 22/12/2026. **Base aceita:** c93a3b82b230f511ef2050616ce599e61d818eee.
**Estado:** testes técnicos integrados concluídos na candidata; liberação operacional **BLOQUEADA**, pendente de revisão de concorrência/contrato de sessão, homologação visual integrada e alinhamento com Dhiogo. Não houve merge ou deploy.

## Ambiente e isolamento

- PostgreSQL nativo **17.12**, distribuição @embedded-postgres/linux-x64 17.12.0-beta.19, cluster recém-criado, loopback 127.0.0.1:5432, TLS verificado para gateway, leitor e resolvedor. Banco operacional fictício `excelencia5_piloto`; sete perfis/quatro filiais inventados; sem restauração de dados reais.
- GoTrue **v2.185.0** real, extraído do manifesto amd64 da imagem pública supabase/gotrue (sha256:85b4575908b0cb6fa27f0e9a355cf499e98f6c8915f8e17befbd7299bf2b2aab), digest verificado. Banco Auth separado `eul03_auth_descartavel`, 65 migrações reais aplicadas, sete contas exclusivamente example.test; sem envio de e-mail. JWT curto e cookie HttpOnly/Secure; chamadas HTTPS reais ao Auth através de proxy TLS local com CA descartável.
- Next.js compilado, ouvindo apenas loopback:39872. Requisições ao endpoint existente, sem substituir handler, gateway, sessão ou cliente PG por mocks. Foram exercitados os papéis reais limitados do gateway definidos no piloto; a estrutura de vínculo de identidade/resolvedor e o leitor mínimo de perfis foram reconstruídos como fixture a partir do contrato existente (não são cópia de toda a infraestrutura operacional). Não é homologação do futuro contrato cloud.
- O GRANT EXECUTE foi feito **somente neste cluster descartável**, após a suíte SQL; nenhum GRANT foi incorporado à candidata nem realizado fora dele. Serviços encerrados ao final.

## Resultados objetivos

| Verificação | Resultado |
|---|---|
| Suíte SQL existente, sem alteração | 45/45 aprovadas, antes e depois da candidata, rollback confirmado |
| Testes SQL concorrentes pelo login/papel restrito | 4/4 na candidata; teste de UPDATE direto rejeitado (42501) |
| HTTP real com GoTrue e PostgreSQL | 34/34 verificações aprovadas após correções |
| Testes Node de gestão de usuários | 261/261 aprovados |
| Regressão completa `npm run test:rules` | Aprovada |
| Typecheck e build | Aprovados |
| npm ci reproduzível | npm 10.9.4 em Node 24.24.0: sucesso (483 dependências com scripts); lockfile idêntico. npm 11.21.3 acusou opcionais ausentes (Sharp/Supabase), conforme EUL.03.04. Não alterar lockfile nem CI compartilhado sem alinhamento; recomendar fixar versão conhecida de npm e validar Node 22 adotado pelo CI. |

Verificações HTTP: login de gestor, usuário comum e gestor leitura; recusa de inativo e acesso sem sessão; capacidade individual exata; recusa de origem, autoedição, administrador, inativo, externo, privilégio especial, nova filial externa/inativa, permissão ausente/admin e campos ilegais (email/senha/administrador/ativo); auditoria inexistente após recusas; edição de nome, filial e permissões, persistência via GET e histórico antes/depois; estado antigo 409; no-op sem nova auditoria; duas edições concorrentes (200/409); revogação após consulta; função sem EXECUTE; revogação PostgreSQL na espera do PATCH; cadastro desligado apenas no laboratório e DELETE indisponível; logout concorrente Auth com rollback 403; cookie revogado 403; nenhuma auditoria adicional após recusa. As operações de cadastro/política de senha existentes não foram reimplementadas. Não houve homologação manual em navegador.

## Achados de segurança e correções candidatas

1. **Revogação PostgreSQL concorrente.** Reproduzido na base: a função de edição concluía, outro cliente removia Configurações:Editar e confirmava, e o primeiro cliente ainda confirmava edição/auditoria. A função original só serializava participantes que já usavam a mesma chave advisory. A candidata SQL `db/piloto/usuarios/serializar-revogacao-edicao.sql` adiciona triggers BEFORE STATEMENT para INSERT/UPDATE/DELETE/TRUNCATE em perfis, filiais, associações de filial, permissões e vínculos de identidade, com a mesma chave da edição. Se edição ganha a chave, revogação espera o commit; se revogação ganha e confirma, edição revalida e recebe 42501. Testadas permissão, filial e identidade, sem auditoria de sucesso após rejeição. Mantém a função existente, papel restrito e ausência de EXECUTE operacional. **Revisão necessária:** bloqueio amplo pode aumentar contenção e gerar deadlocks em transações com ordem de locks diferente; validar regressão de todas as rotinas que modificam essas tabelas antes de qualquer aplicação, incluindo importações/migração. Não aplicar automaticamente.
2. **Revogação Auth durante PATCH.** No primeiro ensaio real, logout confirmado no GoTrue com PATCH já aguardando advisory lock produziu PATCH 200; o cookie anterior já era recusado por GET (403). Correção na API/gateway: revalidação obrigatória da mesma sessão e escopo após função SQL, imediatamente antes do COMMIT; resultado negativo ou falha do Auth causa rollback integral. Após rebuild, cenário reproduzido agora retorna 403, sem nova auditoria; cookie revogado permanece recusado.
3. **Limite residual:** GoTrue e PostgreSQL operacional estão em bancos distintos. Existe uma janela entre a resposta da revalidação final e o COMMIT para logout/revogação EXCLUSIVAMENTE no Auth. A candidata reduz a janela, mas não estabelece atomicidade distribuída nem garante revogação instantânea. Para fechar esse gate, alinhar um registro/fence de sessão revogável no banco operacional e protocolo entre os serviços, com revisão e testes próprios (incluindo expiração, logout, revogação externa, falha de comunicação, rollback e concorrência). Não integrar novo contrato cloud nesta branch sem acordo. **Não declarar EUL.03.05 liberada para produção.**

## Reprodução

Arquivos de laboratório em `scripts/usuarios/homologacao-eul03/`:
- Novo cluster PG17 local com porta 5432, TLS para postgres.piloto.example; data_directory próprio. Iniciar com novo banco vazio, exclusivamente dados fictícios.
- Definir EUL03_CLUSTER_DESCARTAVEL=SIM, EUL03_RUNTIME (diretório externo ao repo), EUL03_PGDATA (runtime/data), EUL03_FIXTURE_JSON (runtime/creds.json), EUL03_PG_CA (runtime/data/server.crt). `node scripts/usuarios/homologacao-eul03/preparar.cjs` cria banco e papéis, executa SQL existente e concede edição somente à fixture. `node scripts/usuarios/homologacao-eul03/concorrencia.cjs` demonstra reprovação da base, aplica candidata no laboratório, verifica ordenação e roda 45 verificações novamente; executar em fixture nova.
- Disponibilizar executável GoTrue v2.185.0 em runtime/gotrue e os arquivos SQL da imagem em runtime/auth-migrations; `node scripts/usuarios/homologacao-eul03/preparar-auth.cjs` cria banco Auth e segredos aleatórios locais. `npm run build` sem credenciais operacionais. `bash scripts/usuarios/homologacao-eul03/executar-http.sh` aplica migrações Auth no laboratório, inicia servidores locais e executa HTTP. Requer fixture operacional no estado inicial sem auditoria. O teste não usa mock de Auth, não altera arquivos de ambiente operacionais e encerra servidores; parar PG e descartar todo runtime após execução. Não versionar certificados privados, JWTs, senhas, dados, logs Auth ou arquivos de ambiente.
- O ensaio de Auth foi configurado inicialmente por comandos locais equivalentes; os scripts registram a reprodução para revisão. A homologação visual integrada e o contrato completo real de vínculo/infraestrutura não foram ensaiados.

**Solicitação ao Dhiogo:** revisar a candidata de serialização (inclusive impacto/ordem dos locks), a verificação pré-COMMIT e o gate de revogação entre serviços; decidir contrato de sessão/fence e estratégia de npm/CI, antes de nova autorização. Manter PR em rascunho, sem merge, deploy, banco real, concessão operacional ou operações administrativas extras. A política de senha atual permanece; nova ativação de uso único será tratada em contrato próprio, sem senha reutilizável de quatro caracteres.
