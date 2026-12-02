-- SOMENTE POSTGRESQL DESCARTAVEL DO CI.

BEGIN;

DO $$
DECLARE
  v_funcao text :=
    'excelencia_notas_privado_ci.confirmar_preparacao_notas_interna(text,text,jsonb,text,text,text,text)';

  v_anterior text :=
    'public.confirmar_importacao_notas_pilares(text,jsonb,text,text)';

  v_confirmador text :=
    'excelencia_notas_confirmador_ci';

  v_executor text :=
    'excelencia_notas_executor_ci';

  v_papel text;
  v_tabela text;
  v_privilegio text;
BEGIN
  IF current_database() <> 'excelencia5_homologacao'
     OR current_user <> 'excelencia5_app'
     OR current_setting(
       'excelencia.ci_descartavel', true
     ) IS DISTINCT FROM 'true'
  THEN
    RAISE EXCEPTION 'Banco descartavel obrigatorio';
  END IF;

  FOREACH v_papel IN ARRAY ARRAY[
    v_confirmador, v_executor
  ] LOOP

    IF EXISTS (
      SELECT 1 FROM pg_catalog.pg_roles
      WHERE rolname = v_papel
        AND (
          rolcanlogin OR rolsuper OR rolbypassrls
          OR rolcreaterole OR rolcreatedb
          OR rolreplication OR rolinherit
        )
    ) THEN
      RAISE EXCEPTION
        'Privilegios excessivos: %', v_papel;
    END IF;

  END LOOP;

  IF pg_has_role(
    v_confirmador, v_executor, 'MEMBER'
  ) THEN
    RAISE EXCEPTION
      'Confirmador pode assumir papel executor';
  END IF;

  IF NOT has_function_privilege(
    v_confirmador, v_funcao, 'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Confirmador sem EXECUTE';
  END IF;

  IF has_function_privilege(
    v_confirmador, v_anterior, 'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'RPC anterior acessivel';
  END IF;

  FOREACH v_papel IN ARRAY ARRAY[
    'anon',
    'authenticated',
    'excelencia_notas_preparador_ci'
  ] LOOP

    IF has_function_privilege(
      v_papel, v_funcao, 'EXECUTE'
    ) THEN
      RAISE EXCEPTION
        'Funcao exposta ao papel %', v_papel;
    END IF;

    IF has_function_privilege(
      v_papel, v_anterior, 'EXECUTE'
    ) THEN
      RAISE EXCEPTION
        'RPC anterior exposta ao papel %', v_papel;
    END IF;

    IF has_schema_privilege(
      v_papel,
      'excelencia_notas_privado_ci',
      'USAGE'
    ) THEN
      RAISE EXCEPTION
        'Schema privado exposto ao papel %', v_papel;
    END IF;

  END LOOP;

  FOREACH v_tabela IN ARRAY ARRAY[
    'public.preparacoes_notas',
    'public.notas_mensais',
    'public.importacoes',
    'public.auditoria'
  ] LOOP

    FOREACH v_privilegio IN ARRAY ARRAY[
      'SELECT','INSERT','UPDATE','DELETE'
    ] LOOP

      IF has_table_privilege(
        v_confirmador, v_tabela, v_privilegio
      ) THEN
        RAISE EXCEPTION
          'Acesso direto indevido: % %',
          v_tabela, v_privilegio;
      END IF;

      IF v_privilegio <> 'DELETE'
        AND has_any_column_privilege(
          v_confirmador, v_tabela, v_privilegio
        )
      THEN
        RAISE EXCEPTION
          'Acesso a coluna indevido: % %',
          v_tabela, v_privilegio;
      END IF;

    END LOOP;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_roles r
      ON r.oid = p.proowner
    WHERE p.oid = to_regprocedure(v_funcao)
      AND p.prosecdef
      AND r.rolname = v_executor
      AND NOT r.rolsuper
      AND NOT r.rolbypassrls
  ) THEN
    RAISE EXCEPTION
      'Proprietario da funcao incorreto';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_roles r
      ON r.oid = c.relowner
    WHERE c.oid =
      'public.preparacoes_notas'::regclass
      AND c.relrowsecurity
      AND r.rolname <> v_executor
  ) THEN
    RAISE EXCEPTION
      'RLS ou propriedade da tabela incorreta';
  END IF;

  RAISE NOTICE
    'APROVADO: identidades sem privilegios administrativos';

  RAISE NOTICE
    'APROVADO: confirmador sem acesso direto as tabelas';

  RAISE NOTICE
    'APROVADO: RPC anterior inacessivel';

  RAISE NOTICE
    'APROVADO: schema privado e RLS preservados';
END $$;

ROLLBACK;
