BEGIN;

DO $$
BEGIN
  IF current_database() <> 'excelencia5_piloto' THEN
    RAISE EXCEPTION 'Banco nao autorizado';
  END IF;
END;
$$;

GRANT UPDATE (nome)
ON public.perfis
TO excelencia_usuarios_owner_piloto;

GRANT DELETE ON
  public.filiais_usuario,
  public.permissoes_usuario
TO excelencia_usuarios_owner_piloto;

CREATE POLICY usuarios_owner_edicao_nome
ON public.perfis
FOR UPDATE
TO excelencia_usuarios_owner_piloto
USING (administrador IS FALSE)
WITH CHECK (administrador IS FALSE);

CREATE POLICY usuarios_owner_remocao_filiais
ON public.filiais_usuario
FOR DELETE
TO excelencia_usuarios_owner_piloto
USING (
  EXISTS (
    SELECT 1
    FROM public.perfis p
    WHERE p.usuario_id = filiais_usuario.usuario_id
      AND p.administrador IS FALSE
  )
);

CREATE POLICY usuarios_owner_remocao_permissoes
ON public.permissoes_usuario
FOR DELETE
TO excelencia_usuarios_owner_piloto
USING (
  EXISTS (
    SELECT 1
    FROM public.perfis p
    WHERE p.usuario_id = permissoes_usuario.usuario_id
      AND p.administrador IS FALSE
  )
);

CREATE FUNCTION
  excelencia_usuarios_privado_piloto.editar_usuario(
    p_usuario uuid,
    p_nome text,
    p_filiais uuid[],
    p_permissoes text[],
    p_estado_esperado jsonb
  )
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin uuid;
  v_perfil public.perfis%ROWTYPE;
  v_antes jsonb;
  v_depois jsonb;
  v_filial uuid;
  v_permissao text;

  v_permissoes_delegaveis CONSTANT text[] := ARRAY[
    'Visão geral:Visualizar',
    'Ranking e relatórios:Visualizar',
    'Ranking e relatórios:Exportar',
    'Pendências:Visualizar',
    'Pendências:Exportar',
    'Importações:Visualizar',
    'Importações:Importar',
    'importar:acidentes',
    'importar:advertencias',
    'importar:produtividade',
    'importar:dirigibilidade',
    'importar:jornada',
    'importar:treinamentos'
  ];

BEGIN

  IF current_database() <> 'excelencia5_piloto' THEN

    RAISE EXCEPTION 'Banco nao autorizado'
      USING ERRCODE = '42501';

  END IF;

  -- Serializa as operacoes futuras de gestao de contas
  -- que utilizarem este mesmo bloqueio transacional.
  PERFORM pg_advisory_xact_lock(2027,151131);

  v_admin :=
    excelencia_usuarios_privado_piloto.validar_gestor();

  IF p_usuario IS NULL
     OR p_usuario = v_admin
  THEN

    RAISE EXCEPTION 'Usuario nao autorizado'
      USING ERRCODE = '42501';

  END IF;

  IF p_nome IS NULL
     OR char_length(btrim(p_nome)) NOT BETWEEN 3 AND 120
     OR coalesce(cardinality(p_filiais),0)
        NOT BETWEEN 1 AND 200
     OR coalesce(cardinality(p_permissoes),0)
        NOT BETWEEN 1 AND 13
     OR array_ndims(p_filiais) IS DISTINCT FROM 1
     OR array_ndims(p_permissoes) IS DISTINCT FROM 1
     OR p_estado_esperado IS NULL
     OR jsonb_typeof(p_estado_esperado) <> 'object'
  THEN

    RAISE EXCEPTION 'Dados de edicao invalidos'
      USING ERRCODE = '22023';

  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(p_filiais) AS f
    WHERE f IS NULL
  ) OR EXISTS (
    SELECT 1
    FROM unnest(p_permissoes) AS p
    WHERE p IS NULL
  ) THEN

    RAISE EXCEPTION 'Valores nulos nao permitidos'
      USING ERRCODE = '22023';

  END IF;

  IF (
    SELECT count(DISTINCT f)
    FROM unnest(p_filiais) AS f
  ) <> cardinality(p_filiais)
  OR (
    SELECT count(DISTINCT p)
    FROM unnest(p_permissoes) AS p
  ) <> cardinality(p_permissoes)
  THEN

    RAISE EXCEPTION 'Valores duplicados'
      USING ERRCODE = '22023';

  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM excelencia_identidades_privado_piloto.vinculos v
    WHERE v.usuario_operacional_id = v_admin
      AND v.emissor =
        'excelencia-auth-piloto-20261204'
      AND v.ativo IS TRUE
  ) THEN

    RAISE EXCEPTION 'Identidade administrativa invalida'
      USING ERRCODE = '42501';

  END IF;

  SELECT *
  INTO v_perfil
  FROM public.perfis
  WHERE usuario_id = p_usuario
    AND administrador IS FALSE
  FOR UPDATE;

  IF NOT FOUND OR v_perfil.ativo IS NOT TRUE THEN

    RAISE EXCEPTION 'Usuario indisponivel para edicao'
      USING ERRCODE = '42501';

  END IF;

  -- O usuario atual precisa estar integralmente
  -- contido no escopo de filiais do administrador.

  IF NOT EXISTS (
    SELECT 1
    FROM public.filiais_usuario
    WHERE usuario_id = p_usuario
  ) OR EXISTS (
    SELECT 1
    FROM public.filiais_usuario fu
    WHERE fu.usuario_id = p_usuario
      AND NOT EXISTS (
        SELECT 1
        FROM public.filiais_usuario fa
        JOIN public.filiais f
          ON f.id = fa.filial_id
        WHERE fa.usuario_id = v_admin
          AND fa.filial_id = fu.filial_id
          AND f.ativa IS TRUE
      )
  ) THEN

    RAISE EXCEPTION 'Escopo atual nao autorizado'
      USING ERRCODE = '42501';

  END IF;

  -- Evita alterar contas com privilegios superiores
  -- ao conjunto atualmente delegavel.

  IF EXISTS (
    SELECT 1
    FROM public.permissoes_usuario pu
    WHERE pu.usuario_id = p_usuario
      AND (
        NOT (pu.permissao = ANY(v_permissoes_delegaveis))
        OR NOT EXISTS (
          SELECT 1
          FROM public.permissoes_usuario pa
          WHERE pa.usuario_id = v_admin
            AND pa.permissao = pu.permissao
        )
      )
  ) THEN

    RAISE EXCEPTION 'Privilegios atuais nao delegaveis'
      USING ERRCODE = '42501';

  END IF;

  FOREACH v_filial IN ARRAY p_filiais LOOP

    IF NOT EXISTS (
      SELECT 1
      FROM public.filiais f
      JOIN public.filiais_usuario fu
        ON fu.filial_id = f.id
      WHERE f.id = v_filial
        AND f.ativa IS TRUE
        AND fu.usuario_id = v_admin
    ) THEN

      RAISE EXCEPTION 'Nova filial nao autorizada'
        USING ERRCODE = '42501';

    END IF;

  END LOOP;

  FOREACH v_permissao IN ARRAY p_permissoes LOOP

    IF NOT (
      v_permissao = ANY(v_permissoes_delegaveis)
    ) OR NOT EXISTS (
      SELECT 1
      FROM public.permissoes_usuario
      WHERE usuario_id = v_admin
        AND permissao = v_permissao
    ) THEN

      RAISE EXCEPTION 'Permissao nao delegavel'
        USING ERRCODE = '42501';

    END IF;

  END LOOP;

  IF NOT EXISTS (
    SELECT 1
    FROM unnest(p_permissoes) AS p
    WHERE p LIKE '%:Visualizar'
  ) THEN

    RAISE EXCEPTION 'Permissao de visualizacao necessaria'
      USING ERRCODE = '22023';

  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(p_permissoes) AS p
    WHERE p LIKE 'importar:%'
  ) AND NOT (
    ARRAY[
      'Importações:Visualizar',
      'Importações:Importar'
    ] <@ p_permissoes
  ) THEN

    RAISE EXCEPTION 'Combinacao de importacao invalida'
      USING ERRCODE = '22023';

  END IF;

  IF (
    'Ranking e relatórios:Exportar' = ANY(p_permissoes)
    AND NOT (
      'Ranking e relatórios:Visualizar' = ANY(p_permissoes)
    )
  ) OR (
    'Pendências:Exportar' = ANY(p_permissoes)
    AND NOT (
      'Pendências:Visualizar' = ANY(p_permissoes)
    )
  ) OR (
    'Importações:Importar' = ANY(p_permissoes)
    AND NOT (
      'Importações:Visualizar' = ANY(p_permissoes)
    )
  ) THEN

    RAISE EXCEPTION 'Combinacao de permissoes invalida'
      USING ERRCODE = '22023';

  END IF;

  -- Estado canonico utilizado para detectar
  -- alteracoes posteriores a abertura da edicao.

  SELECT jsonb_build_object(
    'nome', v_perfil.nome,
    'administrador', v_perfil.administrador,
    'ativo', v_perfil.ativo,
    'filiais', coalesce((
      SELECT jsonb_agg(filial_id ORDER BY filial_id)
      FROM public.filiais_usuario
      WHERE usuario_id = p_usuario
    ), '[]'::jsonb),
    'permissoes', coalesce((
      SELECT jsonb_agg(permissao ORDER BY permissao)
      FROM public.permissoes_usuario
      WHERE usuario_id = p_usuario
    ), '[]'::jsonb)
  )
  INTO v_antes;

  IF v_antes IS DISTINCT FROM p_estado_esperado THEN

    RAISE EXCEPTION 'Estado alterado por outra operacao'
      USING ERRCODE = '40001';

  END IF;

  SELECT jsonb_build_object(
    'nome', btrim(p_nome),
    'administrador', false,
    'ativo', true,
    'filiais', (
      SELECT jsonb_agg(f ORDER BY f)
      FROM unnest(p_filiais) AS f
    ),
    'permissoes', (
      SELECT jsonb_agg(p ORDER BY p)
      FROM unnest(p_permissoes) AS p
    )
  )
  INTO v_depois;

  IF v_antes = v_depois THEN

    RETURN jsonb_build_object(
      'usuarioId', p_usuario,
      'alterado', false,
      'estado', v_antes
    );

  END IF;

  UPDATE public.perfis
  SET nome = btrim(p_nome)
  WHERE usuario_id = p_usuario
    AND administrador IS FALSE
    AND ativo IS TRUE;

  IF NOT FOUND THEN

    RAISE EXCEPTION 'Edicao nao confirmada'
      USING ERRCODE = '42501';

  END IF;

  DELETE FROM public.filiais_usuario
  WHERE usuario_id = p_usuario
    AND NOT (filial_id = ANY(p_filiais));

  INSERT INTO public.filiais_usuario(
    usuario_id,
    filial_id
  )
  SELECT p_usuario, f
  FROM unnest(p_filiais) AS f
  ON CONFLICT DO NOTHING;

  DELETE FROM public.permissoes_usuario
  WHERE usuario_id = p_usuario
    AND NOT (permissao = ANY(p_permissoes));

  INSERT INTO public.permissoes_usuario(
    usuario_id,
    permissao
  )
  SELECT p_usuario, p
  FROM unnest(p_permissoes) AS p
  ON CONFLICT DO NOTHING;

  INSERT INTO public.auditoria(
    tabela,
    registro_id,
    acao,
    usuario_id,
    antes,
    depois
  )
  VALUES (
    'perfis',
    p_usuario::text,
    'edicao_usuario',
    v_admin,
    v_antes,
    v_depois
  );

  RETURN jsonb_build_object(
    'usuarioId', p_usuario,
    'alterado', true,
    'estado', v_depois
  );

END;
$$;

REVOKE ALL ON FUNCTION
  excelencia_usuarios_privado_piloto.editar_usuario(
    uuid,text,uuid[],text[],jsonb
  )
FROM PUBLIC, anon, authenticated,
  excelencia_usuarios_gateway_piloto,
  excelencia_usuarios_login_piloto;

ALTER FUNCTION
  excelencia_usuarios_privado_piloto.editar_usuario(
    uuid,text,uuid[],text[],jsonb
  )
OWNER TO excelencia_usuarios_owner_piloto;

-- O gateway permanece sem EXECUTE nesta etapa.
-- A liberacao depende da homologacao SQL isolada.

COMMIT;
