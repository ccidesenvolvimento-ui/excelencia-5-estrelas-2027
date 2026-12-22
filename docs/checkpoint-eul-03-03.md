# EUL.03.03 — Política de senha e primeiro acesso

Base EUL.03.02: a9a7065add1a81413c943bca4b75334ff00c1afd.

## Inspeção e regressão
- Cadastro real exige mínimo de 12 caracteres, maiúscula/minúscula/número/símbolo e limite de 72 bytes no validador Auth. A rota HTTP e componente existente mantêm esse contrato.
- Login atual recebe e-mail/senha e consulta o serviço Auth; não existe neste fluxo um contrato aprovado de credencial de ativação e sessão restrita de primeiro acesso.
- O limitador existente é por processo Node; não substitui um limitador persistente distribuído para credenciais curtas de ativação.
- 10/10 testes nativos (política existente e limitação por conta) passaram com dados fictícios. Não há chamadas a Auth ou banco.

## Decisão pendente de aprovação conjunta
A interface isolada EUL.02 validou a experiência 4 → 8, mas não constitui aprovação de uma política operacional. Não reduzir a política atual, não usar senha reutilizável de quatro caracteres e não publicar alteração operacional.

Proposta para negociação: código de ativação aleatório de uso único (preferencialmente ao menos seis dígitos/equivalente, ou link seguro), expiração curta, limite persistente de tentativas e emissão somente pelo servidor; nenhuma sessão operacional antes da troca. Validar identidade, consumo atômico, revogação/reemissão, auditoria sem segredos e bloqueio de rotas/API/banco enquanto a ativação estiver pendente. Para senha definitiva, avaliar mínimo 15 se for fator único, ou mínimo 8 em MFA, conforme NIST SP 800-63B-4 (https://pages.nist.gov/800-63-4/sp800-63b.html). Qualquer divergência precisa de aprovação expressa e revisão de risco. 

A etapa permanece **parcialmente concluída**: regressão da política atual validada; novo contrato aguarda decisão de Dhiogo e Euler. Sem alteração de produção, Auth, política vigente ou banco.
