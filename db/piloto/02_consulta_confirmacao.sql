BEGIN;

DO $$
BEGIN
  IF current_database() <> 'excelencia5_piloto'
     OR current_user <> 'postgres'
  THEN
    RAISE EXCEPTION 'Laboratorio incorreto';
  END IF;

  IF (
    SELECT count(*)
    FROM public.preparacoes_notas
    WHERE consumido_em IS NOT NULL
      AND importacao_id IS NOT NULL
  ) <> 1 THEN
    RAISE EXCEPTION 'Fixture integrada indisponivel';
  END IF;
END $$;

CREATE FUNCTION
  excelencia_notas_privado_piloto.consultar_confirmacao_notas_interna(
    p_identificador text
  )
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_usuario uuid;
  v_preparacao public.preparacoes_notas%ROWTYPE;
BEGIN

  v_usuario := auth.uid();

  IF v_usuario IS NULL THEN
    RAISE EXCEPTION 'Consulta nao autorizada'
      USING ERRCODE = '42501';
  END IF;

  IF p_identificador IS NULL
     OR p_identificador !~ '^[a-f0-9]{32}$'
  THEN
    RAISE EXCEPTION 'Identificador invalido'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_preparacao
  FROM public.preparacoes_notas
  WHERE identificador = p_identificador
    AND usuario_id = v_usuario;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Preparacao indisponivel'
      USING ERRCODE = '42501';
  END IF;

  IF public.pode_importar_tipo(v_preparacao.tipo)
     IS DISTINCT FROM true
  THEN
    RAISE EXCEPTION 'Consulta nao autorizada'
      USING ERRCODE = '42501';
  END IF;

  IF v_preparacao.consumido_em IS NOT NULL
     AND v_preparacao.importacao_id IS NOT NULL
  THEN
    RETURN pg_catalog.jsonb_build_object(
      'preparacaoId', p_identificador,
      'estado', 'confirmada',
      'importacaoId', v_preparacao.importacao_id,
      'inseridos', v_preparacao.quantidade,
      'preparacaoConsumida', true,
      'gravacaoExecutada', true,
      'resultadoDefinitivo', true
    );
  END IF;

  -- Uma consulta sem consumo visivel nao comprova
  -- que outra transacao deixou de confirmar.
  -- Nunca autorizar reenvio apenas por este resultado.

  RETURN pg_catalog.jsonb_build_object(
    'preparacaoId', p_identificador,
    'estado',
      CASE
        WHEN v_preparacao.expira_em <= clock_timestamp()
          THEN 'expirada_sem_consumo_visivel'
        ELSE 'pendente'
      END,
    'resultadoDefinitivo', false,
    'necessitaConciliacao', true
  );

END $$;

ALTER FUNCTION
  excelencia_notas_privado_piloto.consultar_confirmacao_notas_interna(text)
OWNER TO excelencia_notas_executor_piloto;

REVOKE ALL ON FUNCTION
  excelencia_notas_privado_piloto.consultar_confirmacao_notas_interna(text)
FROM PUBLIC, anon, authenticated,
  excelencia_notas_preparador_piloto;

GRANT EXECUTE ON FUNCTION
  excelencia_notas_privado_piloto.consultar_confirmacao_notas_interna(text)
TO excelencia_notas_confirmador_piloto;

SAVEPOINT testes;

DO $$
DECLARE
  v_funcao text :=
    'excelencia_notas_privado_piloto.consultar_confirmacao_notas_interna(text)';
BEGIN

  IF NOT has_function_privilege(
    'excelencia_notas_confirmador_piloto',
    v_funcao,
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Confirmador sem acesso';
  END IF;

  IF has_function_privilege(
    'anon', v_funcao, 'EXECUTE'
  ) OR has_function_privilege(
    'authenticated', v_funcao, 'EXECUTE'
  ) OR has_function_privilege(
    'excelencia_notas_preparador_piloto',
    v_funcao, 'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Privilegio indevido';
  END IF;

  RAISE NOTICE
    'APROVADO: consulta exclusiva do confirmador';

END $$;

SELECT pg_catalog.set_config(
  'excelencia.teste_preparacao_id',
  (
    SELECT identificador
    FROM public.preparacoes_notas
    WHERE consumido_em IS NOT NULL
  ),
  true
) IS NOT NULL AS fixture_identificada;

SET LOCAL ROLE excelencia_notas_confirmador_piloto;

DO $$
DECLARE
  v_id text :=
    current_setting('excelencia.teste_preparacao_id');

  v_resultado jsonb;

  v_usuario text :=
    '85000000-0000-4000-8000-000000000001';

  v_outro text :=
    '85000000-0000-4000-8000-000000000002';

BEGIN

  PERFORM pg_catalog.set_config(
    'request.jwt.claim.sub', '', true
  );

  BEGIN
    PERFORM
      excelencia_notas_privado_piloto.consultar_confirmacao_notas_interna(v_id);

    RAISE EXCEPTION 'Consulta sem identidade aceita';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'APROVADO: identidade obrigatoria';
  END;

  PERFORM pg_catalog.set_config(
    'request.jwt.claim.sub', v_outro, true
  );

  BEGIN
    PERFORM
      excelencia_notas_privado_piloto.consultar_confirmacao_notas_interna(v_id);

    RAISE EXCEPTION 'Preparacao alheia acessivel';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'APROVADO: preparacao alheia bloqueada';
  END;

  PERFORM pg_catalog.set_config(
    'request.jwt.claim.sub', v_usuario, true
  );

  BEGIN
    PERFORM
      excelencia_notas_privado_piloto.consultar_confirmacao_notas_interna(
        repeat('f', 32)
      );

    RAISE EXCEPTION 'Preparacao inexistente acessivel';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'APROVADO: inexistente bloqueada';
  END;

  BEGIN
    PERFORM
      excelencia_notas_privado_piloto.consultar_confirmacao_notas_interna(
        'invalido'
      );

    RAISE EXCEPTION 'Identificador invalido aceito';
  EXCEPTION WHEN invalid_parameter_value THEN
    RAISE NOTICE 'APROVADO: identificador validado';
  END;

  v_resultado :=
    excelencia_notas_privado_piloto.consultar_confirmacao_notas_interna(v_id);

  IF v_resultado->>'estado' IS DISTINCT FROM 'confirmada'
     OR v_resultado->>'preparacaoId' IS DISTINCT FROM v_id
     OR v_resultado->>'importacaoId' IS NULL
     OR (v_resultado->>'inseridos')::integer
          IS DISTINCT FROM 1
     OR (v_resultado->>'gravacaoExecutada')::boolean
          IS DISTINCT FROM true
     OR (v_resultado->>'resultadoDefinitivo')::boolean
          IS DISTINCT FROM true
  THEN
    RAISE EXCEPTION 'Recibo inconsistente';
  END IF;

  RAISE NOTICE 'APROVADO: recibo confirmado recuperado';

  BEGIN
    PERFORM 1 FROM public.preparacoes_notas;

    RAISE EXCEPTION 'Leitura direta permitida';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'APROVADO: leitura direta bloqueada';
  END;

END $$;

RESET ROLE;

-- Testar revogacao da permissao do proprietario.

DELETE FROM public.permissoes_usuario
WHERE usuario_id =
  '85000000-0000-4000-8000-000000000001'
  AND permissao = 'importar:produtividade';

SET LOCAL ROLE excelencia_notas_confirmador_piloto;

DO $$
BEGIN

  PERFORM pg_catalog.set_config(
    'request.jwt.claim.sub',
    '85000000-0000-4000-8000-000000000001',
    true
  );

  BEGIN
    PERFORM
      excelencia_notas_privado_piloto.consultar_confirmacao_notas_interna(
        current_setting('excelencia.teste_preparacao_id')
      );

    RAISE EXCEPTION 'Permissao revogada aceita';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'APROVADO: permissao revogada bloqueada';
  END;

END $$;

RESET ROLE;

ROLLBACK TO SAVEPOINT testes;

RELEASE SAVEPOINT testes;

DO $$
BEGIN
  IF (
    SELECT count(*) FROM public.notas_mensais
  ) <> 2 OR (
    SELECT count(*) FROM public.importacoes
  ) <> 1 OR (
    SELECT count(*) FROM public.preparacoes_notas
  ) <> 1 THEN
    RAISE EXCEPTION 'Dados operacionais alterados';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.permissoes_usuario
    WHERE usuario_id =
      '85000000-0000-4000-8000-000000000001'
      AND permissao = 'importar:produtividade'
  ) THEN
    RAISE EXCEPTION 'Permissao nao restaurada';
  END IF;

  RAISE NOTICE 'APROVADO: dados e permissoes preservados';
END $$;

COMMIT;
