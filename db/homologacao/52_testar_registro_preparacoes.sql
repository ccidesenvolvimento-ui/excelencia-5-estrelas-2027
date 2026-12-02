-- EXCELENCIA 2027 - TESTE 12Z.13.4.8
-- SOMENTE CI DESCARTAVEL.
-- FIXTURES REVERTIDOS POR ROLLBACK.

BEGIN;

DO $$
BEGIN
  IF current_database()
       <> 'excelencia5_homologacao'
    OR current_user <> 'excelencia5_app'
    OR current_setting(
      'excelencia.ci_descartavel', true
    ) IS DISTINCT FROM 'true'
  THEN
    RAISE EXCEPTION
      'Execucao fora do banco descartavel';
  END IF;
END $$;

DO $$
DECLARE
  v_usuario uuid :=
    '79000000-0000-4000-8000-000000000001';

  v_id text :=
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab';

  v_registro jsonb;
  v_retorno text;
  v_duplicado boolean := false;
  v_invalido boolean := false;
BEGIN
  IF pg_catalog.has_function_privilege(
    'authenticated',
    'public.registrar_preparacao_notas_interna(jsonb)',
    'EXECUTE'
  ) OR pg_catalog.has_function_privilege(
    'anon',
    'public.registrar_preparacao_notas_interna(jsonb)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION
      'Execucao indevidamente concedida';
  END IF;

  IF pg_catalog.has_table_privilege(
    'authenticated',
    'public.preparacoes_notas',
    'INSERT'
  ) THEN
    RAISE EXCEPTION
      'Insercao direta indevidamente concedida';
  END IF;

  INSERT INTO auth.users(id)
  VALUES (v_usuario);

  v_registro :=
    pg_catalog.jsonb_build_object(
      'identificador', v_id,
      'usuario_id', v_usuario,
      'tipo', 'produtividade',
      'arquivo_nome', 'teste-ci.xlsx',
      'sha256', repeat('a', 64),
      'resumo_registros', repeat('b', 64),
      'assinatura_vinculo', repeat('c', 64),
      'quantidade', 1,
      'criado_em',
        pg_catalog.clock_timestamp(),
      'expira_em',
        pg_catalog.clock_timestamp()
          + interval '5 minutes'
    );

  v_retorno :=
    public.registrar_preparacao_notas_interna(
      v_registro
    );

  IF v_retorno IS DISTINCT FROM v_id
     OR (
       SELECT count(*)
       FROM public.preparacoes_notas
       WHERE identificador = v_id
         AND usuario_id = v_usuario
         AND consumido_em IS NULL
         AND importacao_id IS NULL
     ) <> 1
  THEN
    RAISE EXCEPTION
      'Registro interno inconsistente';
  END IF;

  RAISE NOTICE
    'APROVADO: preparacao inserida';

  BEGIN
    PERFORM
      public.registrar_preparacao_notas_interna(
        v_registro
      );
  EXCEPTION WHEN unique_violation THEN
    v_duplicado := true;
  END;

  IF NOT v_duplicado THEN
    RAISE EXCEPTION
      'Identificador duplicado aceito';
  END IF;

  RAISE NOTICE
    'APROVADO: duplicidade bloqueada';

  BEGIN
    PERFORM
      public.registrar_preparacao_notas_interna(
        v_registro
          || '{"consumido_em":null}'::jsonb
      );
  EXCEPTION WHEN invalid_parameter_value THEN
    v_invalido := true;
  END;

  IF NOT v_invalido THEN
    RAISE EXCEPTION
      'Campo de consumo fornecido pelo cliente';
  END IF;

  RAISE NOTICE
    'APROVADO: campos de consumo bloqueados';

  IF (
    SELECT count(*)
    FROM public.preparacoes_notas
    WHERE usuario_id = v_usuario
  ) <> 1 THEN
    RAISE EXCEPTION
      'Tentativas invalidas alteraram registros';
  END IF;

  RAISE NOTICE
    'APROVADO: estado consistente';
  RAISE NOTICE
    'APROVADO: acesso anon/authenticated negado';
END $$;

ROLLBACK;
