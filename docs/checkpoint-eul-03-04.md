# EUL.03.04 — Validação técnica integrada (isolada)

Base: f723065477275bb949d88fec8df7c78ad6c16571 (EUL.03.03).

## Execução em 22/12/2026

- Clonagem da branch concluída no ambiente de execução.
- Node v24.24.0 / npm 11.21.3. `npm ci` falhou por entradas de dependências opcionais faltantes no lockfile (Sharp/Supabase, entre outras). `npm install --no-package-lock --no-audit --no-fund` instalou localmente as dependências sem modificar package.json ou package-lock.json. A instalação reprodutível com npm ci permanece pendente de investigação; não se alterou a árvore de dependências do repositório.
- Teste estático de regressão atualizado para verificar detalhes somente leitura e edição exclusivamente mediante autorização individual; 22/22 aprovados.
- `node --test scripts/usuarios/*.test.cjs scripts/usuarios/*.test.mjs`: 257/257 aprovados.
- `npm run test:rules`: código de saída 0 (regressão completa do projeto).
- `npm run typecheck`: código de saída 0.
- `npm run build`: código de saída 0; rota dinâmica /api/administracao/usuarios compilada.
- Smoke HTTP real do candidato compilado em 127.0.0.1, sem credenciais, flags operacionais desligadas: GET 503, PATCH 403, POST 403, DELETE 405. Nenhuma operação real executada; servidor encerrado.

## Limites

Os testes do contrato HTTP simulam dependências de Auth/PostgreSQL; não substituem ensaio com PostgreSQL e Auth isolados. A suíte SQL existente de 45 verificações não foi executada nesta sessão (sem PostgreSQL/Docker local). Nenhuma autorização de escrita foi concedida; a função do banco permanece bloqueada para o gateway por padrão. Política de senha preservada. EUL.03.04 aprovada quanto a typecheck, build, regressão e smoke fail-closed; validação ponta a ponta com banco/Auth pendente para EUL.03.05. Sem merge, deploy ou banco real.
