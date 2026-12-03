-- EXCELENCIA 2027 - TESTE 12Z.13.4.18.1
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

  IF pg_catalog.has_table_privilege(
    'excelencia_notas_preparador_ci',
    'public.preparacoes_notas',
    'INSERT'
  ) OR pg_catalog.has_any_column_privilege(
    'excelencia_notas_preparador_ci',
    'public.preparacoes_notas',
    'INSERT'
  ) THEN
    RAISE EXCEPTION 'INSERT direto permitido';
  END IF;

  IF pg_catalog.pg_has_role(
    'excelencia_notas_preparador_ci',
    'excelencia_preparador_executor_ci',
    'MEMBER'
  ) THEN
    RAISE EXCEPTION 'Papel operacional assume executor';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_roles
    WHERE rolname =
      'excelencia_preparador_executor_ci'
      AND (
        rolcanlogin
        OR rolsuper
        OR rolbypassrls
        OR rolcreatedb
        OR rolcreaterole
        OR rolreplication
        OR rolinherit
      )
  ) THEN
    RAISE EXCEPTION 'Executor com privilegios excessivos';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_roles r
      ON r.oid = p.proowner
    WHERE p.oid =
      'public.registrar_preparacao_notas_interna(jsonb)'::regprocedure
      AND p.prosecdef
      AND r.rolname =
        'excelencia_preparador_executor_ci'
  ) THEN
    RAISE EXCEPTION 'Proprietario ou modo incorreto';
  END IF;

  IF pg_catalog.has_column_privilege(
    'excelencia_preparador_executor_ci',
    'public.preparacoes_notas',
    'consumido_em',
    'INSERT'
  ) OR pg_catalog.has_column_privilege(
    'excelencia_preparador_executor_ci',
    'public.preparacoes_notas',
    'importacao_id',
    'INSERT'
  ) THEN
    RAISE EXCEPTION 'Executor pode inserir consumo';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class
    WHERE oid =
      'public.preparacoes_notas'::regclass
      AND relrowsecurity
  ) THEN
    RAISE EXCEPTION 'RLS desativada';
  END IF;

  RAISE NOTICE 'APROVADO: executor sem login e sem bypass';
  RAISE NOTICE 'APROVADO: INSERT direto revogado';
  RAISE NOTICE 'APROVADO: RLS preservada';

  RAISE NOTICE 'APROVADO: privilegios minimos';
END $$;

INSERT INTO auth.users(id)
VALUES ('81000000-0000-4000-8000-000000000001');

SET LOCAL ROLE excelencia_notas_preparador_ci;


-- Tentativa de INSERT direto com dados validos.
-- Deve falhar por falta de privilegios,
-- independentemente da validade do registro.

DO $$
BEGIN
  BEGIN
    INSERT INTO public.preparacoes_notas (
      identificador,
      usuario_id,
      tipo,
      arquivo_nome,
      sha256,
      resumo_registros,
      assinatura_vinculo,
      quantidade,
      criado_em,
      expira_em
    )
    VALUES (
      repeat('f', 32),
      '81000000-0000-4000-8000-000000000001',
      'produtividade',
      'bypass-ci.xlsx',
      repeat('a', 64),
      repeat('b', 64),
      repeat('c', 64),
      1,
      statement_timestamp(),
      statement_timestamp() + interval '5 minutes'
    );

    RAISE EXCEPTION 'INSERT direto indevidamente aceito';

  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'APROVADO: tentativa de bypass rejeitada';
  END;
END $$;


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
