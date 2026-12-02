-- EXCELENCIA 2027 - TESTE 12Z.13.4.9
-- Dados ficticios descartados por ROLLBACK.
BEGIN;

DO $$
BEGIN
  IF current_database() <> 'excelencia5_homologacao'
     OR current_user <> 'excelencia5_app'
     OR current_setting(
       'excelencia.ci_descartavel', true
     ) IS DISTINCT FROM 'true'
  THEN
    RAISE EXCEPTION 'Banco de CI incorreto';
  END IF;

  IF pg_catalog.has_function_privilege(
    'authenticated',
    'public.registrar_preparacao_notas_interna(jsonb)',
    'EXECUTE'
  ) OR pg_catalog.has_function_privilege(
    'anon',
    'public.registrar_preparacao_notas_interna(jsonb)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Acesso publico inesperado';
  END IF;

  IF NOT pg_catalog.has_function_privilege(
    'excelencia_notas_preparador_ci',
    'public.registrar_preparacao_notas_interna(jsonb)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Papel interno sem EXECUTE';
  END IF;

  IF pg_catalog.has_table_privilege(
    'excelencia_notas_preparador_ci',
    'public.preparacoes_notas',
    'SELECT'
  ) OR pg_catalog.has_table_privilege(
    'excelencia_notas_preparador_ci',
    'public.preparacoes_notas',
    'UPDATE'
  ) OR pg_catalog.has_table_privilege(
    'excelencia_notas_preparador_ci',
    'public.preparacoes_notas',
    'DELETE'
  ) THEN
    RAISE EXCEPTION 'Permissao excessiva';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles
    WHERE rolname = 'excelencia_notas_preparador_ci'
      AND rolcanlogin
  ) THEN
    RAISE EXCEPTION 'Papel nao deveria aceitar login';
  END IF;

  RAISE NOTICE 'APROVADO: privilegios minimos';
END $$;

INSERT INTO auth.users(id)
VALUES ('81000000-0000-4000-8000-000000000001');

SET LOCAL ROLE excelencia_notas_preparador_ci;

DO $$
DECLARE
  v_id text;
  v_expirado boolean := false;
BEGIN
  SELECT
    public.registrar_preparacao_notas_interna(
      pg_catalog.jsonb_build_object(
        'identificador',
          'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa81',
        'usuario_id',
          '81000000-0000-4000-8000-000000000001',
        'tipo', 'produtividade',
        'arquivo_nome', 'ci-restrito.xlsx',
        'sha256', repeat('a', 64),
        'resumo_registros', repeat('b', 64),
        'assinatura_vinculo', repeat('c', 64),
        'quantidade', 1,
        'criado_em',
          statement_timestamp(),
        'expira_em',
          statement_timestamp() + interval '5 minutes'
      )
    )
  INTO v_id;

  IF v_id <> 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa81'
  THEN
    RAISE EXCEPTION 'Registro interno falhou';
  END IF;

  RAISE NOTICE 'APROVADO: escrita pelo papel interno';

  BEGIN
    PERFORM
      public.registrar_preparacao_notas_interna(
        pg_catalog.jsonb_build_object(
          'identificador',
            'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb81',
          'usuario_id',
            '81000000-0000-4000-8000-000000000001',
          'tipo', 'produtividade',
          'arquivo_nome', 'expirado-ci.xlsx',
          'sha256', repeat('a', 64),
          'resumo_registros', repeat('b', 64),
          'assinatura_vinculo', repeat('c', 64),
          'quantidade', 1,
          'criado_em',
            statement_timestamp() - interval '6 minutes',
          'expira_em',
            statement_timestamp() - interval '1 minute'
        )
      );
  EXCEPTION
    WHEN insufficient_privilege
      OR check_violation THEN
      v_expirado := true;
  END;

  IF NOT v_expirado THEN
    RAISE EXCEPTION 'Preparacao expirada aceita';
  END IF;

  RAISE NOTICE 'APROVADO: expiracao bloqueada';
END $$;

RESET ROLE;

DO $$
BEGIN
  IF current_user <> 'excelencia5_app'
  THEN
    RAISE EXCEPTION 'Papel proprietario nao restaurado';
  END IF;

  IF (
    SELECT count(*)
    FROM public.preparacoes_notas
    WHERE usuario_id =
      '81000000-0000-4000-8000-000000000001'
  ) <> 1 THEN
    RAISE EXCEPTION 'Estado final inesperado';
  END IF;

  RAISE NOTICE 'APROVADO: estado transacional';
END $$;

ROLLBACK;
