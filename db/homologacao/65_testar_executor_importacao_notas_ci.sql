-- SOMENTE POSTGRESQL DESCARTAVEL DO CI.

BEGIN;

DO $$
DECLARE
  v_executor text :=
    'excelencia_importacao_notas_executor_ci';

  v_funcao text :=
    'public.confirmar_importacao_notas_pilares(text,jsonb,text,text)';

  v_papel text;
  v_tabela text;

BEGIN
  IF current_database() <> 'excelencia5_homologacao'
     OR current_user <> 'excelencia5_app'
     OR current_setting(
       'excelencia.ci_descartavel', true
     ) IS DISTINCT FROM 'true'
  THEN
    RAISE EXCEPTION 'Banco descartavel obrigatorio';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_roles
    WHERE rolname = v_executor
      AND NOT rolcanlogin
      AND NOT rolsuper
      AND NOT rolbypassrls
      AND NOT rolcreatedb
      AND NOT rolcreaterole
      AND NOT rolreplication
      AND NOT rolinherit
  ) THEN
    RAISE EXCEPTION 'Executor invalido';
  END IF;

  RAISE NOTICE
    'APROVADO: executor sem login e sem privilegios administrativos';

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_roles r
      ON r.oid = p.proowner
    WHERE p.oid = to_regprocedure(v_funcao)
      AND p.prosecdef
      AND r.rolname = v_executor
  ) THEN
    RAISE EXCEPTION 'Proprietario da RPC incorreto';
  END IF;

  RAISE NOTICE
    'APROVADO: RPC pertence ao executor restrito';

  FOREACH v_papel IN ARRAY ARRAY[
    'anon',
    'authenticated',
    'excelencia_notas_confirmador_ci',
    'excelencia_notas_preparador_ci'
  ] LOOP

    IF has_function_privilege(
      v_papel, v_funcao, 'EXECUTE'
    ) THEN
      RAISE EXCEPTION 'RPC exposta a %', v_papel;
    END IF;

    IF pg_has_role(
      v_papel, v_executor, 'MEMBER'
    ) THEN
      RAISE EXCEPTION 'Executor assumivel por %', v_papel;
    END IF;

  END LOOP;

  IF pg_has_role(
    'excelencia_notas_executor_ci',
    v_executor,
    'MEMBER'
  ) THEN
    RAISE EXCEPTION 'Executor interno assumivel';
  END IF;

  IF NOT has_function_privilege(
    'excelencia_notas_executor_ci',
    v_funcao,
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Cadeia de confirmacao interrompida';
  END IF;

  RAISE NOTICE
    'APROVADO: RPC inacessivel aos usuarios e gateways';

  FOREACH v_tabela IN ARRAY ARRAY[
    'public.colaboradores',
    'public.historico_categorias',
    'public.categorias',
    'public.importacoes',
    'public.notas_mensais',
    'public.auditoria'
  ] LOOP

    IF NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_roles r
        ON r.oid = c.relowner
      WHERE c.oid = to_regclass(v_tabela)
        AND c.relrowsecurity
        AND r.rolname <> v_executor
    ) THEN
      RAISE EXCEPTION 'RLS ou propriedade invalida: %',
        v_tabela;
    END IF;

    IF has_table_privilege(
      v_executor, v_tabela, 'DELETE'
    ) OR has_table_privilege(
      v_executor, v_tabela, 'TRUNCATE'
    ) THEN
      RAISE EXCEPTION 'Exclusao indevida: %', v_tabela;
    END IF;

  END LOOP;

  RAISE NOTICE
    'APROVADO: RLS preservada e exclusao bloqueada';

  IF has_any_column_privilege(
    v_executor,
    'public.notas_mensais',
    'UPDATE'
  ) THEN
    RAISE EXCEPTION 'Executor pode sobrescrever notas';
  END IF;

  IF has_any_column_privilege(
    v_executor,
    'public.ajustes_notas',
    'INSERT'
  ) OR has_any_column_privilege(
    v_executor,
    'public.ajustes_notas',
    'UPDATE'
  ) THEN
    RAISE EXCEPTION 'Executor pode modificar ajustes';
  END IF;

  IF has_any_column_privilege(
    v_executor,
    'public.permissoes_usuario',
    'INSERT'
  ) OR has_any_column_privilege(
    v_executor,
    'public.permissoes_usuario',
    'UPDATE'
  ) THEN
    RAISE EXCEPTION 'Executor pode conceder permissoes';
  END IF;

  IF has_any_column_privilege(
    v_executor,
    'public.perfis',
    'UPDATE'
  ) OR has_any_column_privilege(
    v_executor,
    'public.filiais_usuario',
    'INSERT'
  ) THEN
    RAISE EXCEPTION 'Executor pode alterar autorizacao';
  END IF;

  RAISE NOTICE
    'APROVADO: notas existentes e autorizacoes protegidas';

  IF has_column_privilege(
    v_executor,
    'public.colaboradores',
    'filial_id',
    'UPDATE'
  ) OR has_column_privilege(
    v_executor,
    'public.colaboradores',
    'participa_programa',
    'UPDATE'
  ) OR has_column_privilege(
    v_executor,
    'public.colaboradores',
    'categoria_id',
    'UPDATE'
  ) THEN
    RAISE EXCEPTION 'Executor pode alterar cadastro';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'colaboradores'
      AND policyname =
        'colaboradores_bloqueio_executor_ci'
      AND with_check = 'false'
  ) THEN
    RAISE EXCEPTION 'Politica de bloqueio ausente';
  END IF;

  RAISE NOTICE
    'APROVADO: privilegio de bloqueio sem alteracao cadastral';

END $$;

ROLLBACK;
