-- EXCELENCIA 2027 - ETAPA 12Z.13.4.17.2
-- SOMENTE POSTGRESQL DESCARTAVEL.
-- Identidades correspondentes a sessao ficticia HTTP.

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

-- Usuario ja registrado no teste de preparacao HTTP.

INSERT INTO public.perfis(
  usuario_id, nome, administrador, ativo
)
VALUES (
  '71000000-0000-4000-8000-000000000001',
  'RESPONSAVEL FICTICIO',
  false,
  true
);

INSERT INTO public.permissoes_usuario(
  usuario_id, permissao
)
VALUES (
  '71000000-0000-4000-8000-000000000001',
  'importar:produtividade'
);

INSERT INTO public.empresas(
  id, codigo, nome
)
VALUES (
  '71000000-0000-4000-8000-000000000010',
  '01',
  'EMPRESA FICTICIA'
);

INSERT INTO public.filiais(
  id, empresa_id, codigo, nome, ativa
)
VALUES (
  '71000000-0000-4000-8000-000000000011',
  '71000000-0000-4000-8000-000000000010',
  '001',
  'FILIAL FICTICIA',
  true
);

INSERT INTO public.filiais_usuario(
  usuario_id, filial_id
)
VALUES (
  '71000000-0000-4000-8000-000000000001',
  '71000000-0000-4000-8000-000000000011'
);

INSERT INTO public.colaboradores(
  id, empresa_id, filial_id,
  matricula, nome,
  participa_programa,
  categoria_id, categorizacao_status
)
VALUES (
  '71000000-0000-4000-8000-000000000023',
  '71000000-0000-4000-8000-000000000010',
  '71000000-0000-4000-8000-000000000011',
  '003',
  'PESSOA FICTICIA 3',
  true,
  1,
  'manual'
);

INSERT INTO public.historico_categorias(
  colaborador_id, categoria_id,
  origem, competencia_inicio
)
VALUES (
  '71000000-0000-4000-8000-000000000023',
  1,
  'manual',
  DATE '2027-01-01'
);

COMMIT;
