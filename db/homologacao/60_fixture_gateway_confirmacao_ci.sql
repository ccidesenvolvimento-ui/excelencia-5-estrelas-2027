-- EXCELENCIA 2027 - ETAPA 12Z.13.4.16.2
-- SOMENTE POSTGRESQL DESCARTAVEL DO CI.
-- Fixtures persistidas para teste TCP independente.
-- O volume inteiro sera descartado pelo workflow.

BEGIN;

DO $$
BEGIN
  IF current_database() <> 'excelencia5_homologacao'
     OR current_user <> 'excelencia5_app'
     OR current_setting(
       'excelencia.ci_descartavel', true
     ) IS DISTINCT FROM 'true'
  THEN
    RAISE EXCEPTION 'Banco descartavel obrigatorio';
  END IF;
END $$;

INSERT INTO auth.users (id) VALUES
('85000000-0000-4000-8000-000000000001');

INSERT INTO public.perfis (
  usuario_id, nome, administrador, ativo
) VALUES (
  '85000000-0000-4000-8000-000000000001',
  'Importador CI 12Z1343', false, true
);

INSERT INTO public.permissoes_usuario (
  usuario_id, permissao
) VALUES (
  '85000000-0000-4000-8000-000000000001',
  'importar:produtividade'
);

INSERT INTO public.empresas (
  id, codigo, nome
) VALUES (
  '85000000-0000-4000-8000-000000000010',
  'CI1350', 'Empresa ficticia'
);

INSERT INTO public.filiais (
  id, empresa_id, codigo, nome, ativa
) VALUES (
  '85000000-0000-4000-8000-000000000011',
  '85000000-0000-4000-8000-000000000010',
  'CI50', 'Filial ficticia', true
);

INSERT INTO public.filiais_usuario (
  usuario_id, filial_id
) VALUES (
  '85000000-0000-4000-8000-000000000001',
  '85000000-0000-4000-8000-000000000011'
);

INSERT INTO public.colaboradores (
  id, empresa_id, filial_id,
  matricula, nome,
  participa_programa,
  categoria_id, categorizacao_status
) VALUES
(
  '85000000-0000-4000-8000-000000000021',
  '85000000-0000-4000-8000-000000000010',
  '85000000-0000-4000-8000-000000000011',
  'CI50A', 'Motorista ficticio A',
  true, 1, 'manual'
),
(
  '85000000-0000-4000-8000-000000000022',
  '85000000-0000-4000-8000-000000000010',
  '85000000-0000-4000-8000-000000000011',
  'CI50B', 'Motorista ficticio B',
  true, 1, 'manual'
);

INSERT INTO public.historico_categorias (
  colaborador_id, categoria_id, origem,
  competencia_inicio
) VALUES
(
  '85000000-0000-4000-8000-000000000021',
  1, 'manual', DATE '2027-01-01'
),
(
  '85000000-0000-4000-8000-000000000022',
  1, 'manual', DATE '2027-01-01'
);

-- Nota existente usada para provocar falha
-- depois de uma tentativa de inclusao nova.
INSERT INTO public.notas_mensais (
  colaborador_id, competencia,
  estrela, nota, origem
) VALUES (
  '85000000-0000-4000-8000-000000000022',
  DATE '2027-01-01',
  'produtividade', 65, 'planilha'
);


-- Segundo usuario, autorizado para o mesmo pilar.
-- Ainda assim, nao pode consumir preparacao alheia.

INSERT INTO auth.users(id)
VALUES ('85000000-0000-4000-8000-000000000002');

INSERT INTO public.perfis(
  usuario_id, nome, administrador, ativo
)
VALUES (
  '85000000-0000-4000-8000-000000000002',
  'Segundo importador ficticio', false, true
);

INSERT INTO public.permissoes_usuario(
  usuario_id, permissao
)
VALUES (
  '85000000-0000-4000-8000-000000000002',
  'importar:produtividade'
);

INSERT INTO public.filiais_usuario(
  usuario_id, filial_id
)
VALUES (
  '85000000-0000-4000-8000-000000000002',
  '85000000-0000-4000-8000-000000000011'
);


COMMIT;
