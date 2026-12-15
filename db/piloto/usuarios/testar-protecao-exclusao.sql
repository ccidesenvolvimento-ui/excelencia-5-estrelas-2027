BEGIN;

SET LOCAL statement_timeout = '30s';
SET LOCAL lock_timeout = '5s';

CREATE TEMP TABLE resultados (
  teste text PRIMARY KEY
);

CREATE FUNCTION pg_temp.verificar(
  p_teste text,
  p_condicao boolean
)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN

  IF p_condicao IS NOT TRUE THEN
    RAISE EXCEPTION 'FALHA: %', p_teste;
  END IF;

  INSERT INTO resultados VALUES (p_teste);

  RAISE NOTICE 'APROVADO: %', p_teste;

END;
$$;

-- Autorizacao exclusivamente transacional,
-- no banco descartavel.

GRANT EXECUTE ON FUNCTION
  excelencia_usuarios_privado_piloto
    .alterar_situacao_usuario(uuid,text,text,text)
TO excelencia_usuarios_gateway_piloto;

DO $$
DECLARE

  v_gestor CONSTANT uuid :=
    '93000000-0000-4000-8000-000000000001';

  v_usuario CONSTANT uuid :=
    '93000000-0000-4000-8000-000000000002';

  v_inativo CONSTANT uuid :=
    '93000000-0000-4000-8000-000000000005';

  v_retorno jsonb;
  v_codigo text;
  v_linhas bigint;

BEGIN

  PERFORM pg_temp.verificar(
    '01 - Trigger instalado e habilitado',
    EXISTS (
      SELECT 1
      FROM pg_trigger t
      WHERE t.tgrelid = 'public.perfis'::regclass
        AND t.tgname = 'proteger_usuario_excluido'
        AND t.tgenabled = 'O'
        AND NOT t.tgisinternal
    )
  );

  PERFORM pg_temp.verificar(
    '02 - Sete perfis disponiveis',
    (SELECT count(*) FROM public.perfis) = 7
  );

  PERFORM pg_temp.verificar(
    '03 - Exclusoes inicialmente vazias',
    (
      SELECT count(*)
      FROM excelencia_usuarios_privado_piloto.exclusoes
    ) = 0
  );

  PERFORM set_config(
    'request.jwt.claim.sub',
    v_gestor::text,
    true
  );

  EXECUTE 'SET LOCAL ROLE excelencia_usuarios_gateway_piloto';

  v_retorno :=
    excelencia_usuarios_privado_piloto
      .alterar_situacao_usuario(
        v_usuario,
        'excluir',
        'ativo',
        'Teste de protecao da exclusao'
      );

  EXECUTE 'RESET ROLE';

  PERFORM pg_temp.verificar(
    '04 - Exclusao executada pelo gateway restrito',
    v_retorno->>'situacao' = 'excluido'
    AND v_retorno->'ativo' = 'false'::jsonb
  );

  PERFORM pg_temp.verificar(
    '05 - Perfil excluido permanece inativo',
    EXISTS (
      SELECT 1
      FROM public.perfis p
      WHERE p.usuario_id = v_usuario
        AND p.ativo IS FALSE
    )
  );

  v_codigo := '00000';

  BEGIN

    UPDATE public.perfis
    SET ativo = true
    WHERE usuario_id = v_usuario;

  EXCEPTION WHEN OTHERS THEN

    GET STACKED DIAGNOSTICS
      v_codigo = RETURNED_SQLSTATE;

  END;

  PERFORM pg_temp.verificar(
    '06 - Reativacao direta bloqueada pelo trigger',
    v_codigo = '42501'
  );

  v_codigo := '00000';

  BEGIN

    EXECUTE 'SET LOCAL ROLE excelencia_usuarios_owner_piloto';

    UPDATE public.perfis
    SET ativo = true
    WHERE usuario_id = v_usuario;

    EXECUTE 'RESET ROLE';

  EXCEPTION WHEN OTHERS THEN

    GET STACKED DIAGNOSTICS
      v_codigo = RETURNED_SQLSTATE;

  END;

  PERFORM pg_temp.verificar(
    '07 - Reativacao pelo owner restrito bloqueada',
    v_codigo = '42501'
  );

  EXECUTE 'SET LOCAL ROLE excelencia_usuarios_owner_piloto';

  UPDATE excelencia_usuarios_privado_piloto.exclusoes
  SET motivo = 'Alteracao indevida'
  WHERE usuario_id = v_usuario;

  GET DIAGNOSTICS v_linhas = ROW_COUNT;

  EXECUTE 'RESET ROLE';

  PERFORM pg_temp.verificar(
    '08 - Alteracao do registro de exclusao bloqueada',
    v_linhas = 0
  );

  EXECUTE 'SET LOCAL ROLE excelencia_usuarios_owner_piloto';

  DELETE FROM excelencia_usuarios_privado_piloto.exclusoes
  WHERE usuario_id = v_usuario;

  GET DIAGNOSTICS v_linhas = ROW_COUNT;

  EXECUTE 'RESET ROLE';

  PERFORM pg_temp.verificar(
    '09 - Remocao do registro de exclusao bloqueada',
    v_linhas = 0
  );

  v_codigo := '00000';

  BEGIN

    EXECUTE 'SET LOCAL ROLE excelencia_usuarios_gateway_piloto';

    UPDATE public.perfis
    SET ativo = true
    WHERE usuario_id = v_usuario;

    EXECUTE 'RESET ROLE';

  EXCEPTION WHEN OTHERS THEN

    GET STACKED DIAGNOSTICS
      v_codigo = RETURNED_SQLSTATE;

  END;

  PERFORM pg_temp.verificar(
    '10 - Gateway nao escreve diretamente no perfil',
    v_codigo = '42501'
  );

  PERFORM pg_temp.verificar(
    '11 - Registro de exclusao continua intacto',
    EXISTS (
      SELECT 1
      FROM excelencia_usuarios_privado_piloto.exclusoes e
      WHERE e.usuario_id = v_usuario
        AND e.excluido_por = v_gestor
        AND e.motivo = 'Teste de protecao da exclusao'
    )
  );

  PERFORM pg_temp.verificar(
    '12 - Identidade do excluido permanece bloqueada',
    (
      SELECT
        excelencia_identidades_privado_piloto
          .resolver_identidade(
            v.emissor,
            v.auth_usuario_id
          )
      FROM excelencia_identidades_privado_piloto.vinculos v
      WHERE v.usuario_operacional_id = v_usuario
    ) IS NULL
  );

  EXECUTE 'SET LOCAL ROLE excelencia_usuarios_gateway_piloto';

  v_retorno :=
    excelencia_usuarios_privado_piloto
      .alterar_situacao_usuario(
        v_inativo,
        'reativar',
        'inativo',
        'Teste de reativacao permitida'
      );

  EXECUTE 'RESET ROLE';

  PERFORM pg_temp.verificar(
    '13 - Reativacao de inativo continua permitida',
    v_retorno->>'situacao' = 'ativo'
    AND v_retorno->'ativo' = 'true'::jsonb
  );

  PERFORM pg_temp.verificar(
    '14 - Identidade do reativado restaurada',
    (
      SELECT
        excelencia_identidades_privado_piloto
          .resolver_identidade(
            v.emissor,
            v.auth_usuario_id
          )
      FROM excelencia_identidades_privado_piloto.vinculos v
      WHERE v.usuario_operacional_id = v_inativo
    ) = v_inativo
  );

  PERFORM pg_temp.verificar(
    '15 - Auditoria das duas operacoes preservada',
    (SELECT count(*) FROM public.auditoria) = 2
  );

  PERFORM pg_temp.verificar(
    '16 - Nenhum perfil removido fisicamente',
    (SELECT count(*) FROM public.perfis) = 7
    AND (SELECT count(*) FROM auth.users) = 7
  );

END;
$$;

SELECT count(*) AS testes_aprovados
FROM resultados;

DO $$
BEGIN

  IF (SELECT count(*) FROM resultados) <> 16 THEN
    RAISE EXCEPTION 'Suite incompleta';
  END IF;

END;
$$;

ROLLBACK;
