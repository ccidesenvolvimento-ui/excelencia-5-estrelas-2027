
CREATE SCHEMA IF NOT EXISTS
  excelencia_usuarios_privado_piloto;

REVOKE ALL ON SCHEMA
  excelencia_usuarios_privado_piloto
FROM PUBLIC, anon, authenticated;

CREATE FUNCTION
  excelencia_usuarios_privado_piloto.criar_usuario(
    p_usuario uuid,
    p_auth_usuario uuid,
    p_nome text,
    p_filiais uuid[],
    p_permissoes text[]
  )
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin uuid;
  v_permissao text;
  v_filial uuid;

BEGIN

  IF current_database() <> 'excelencia5_piloto'
  THEN
    RAISE EXCEPTION 'Banco nao autorizado'
      USING ERRCODE = '42501';
  END IF;

  v_admin := auth.uid();

  IF v_admin IS NULL OR NOT EXISTS (

    SELECT 1
    FROM public.perfis
    WHERE usuario_id = v_admin
      AND administrador IS TRUE
      AND ativo IS TRUE

  ) THEN

    RAISE EXCEPTION 'Administrador necessario'
      USING ERRCODE = '42501';

  END IF;

  IF NOT EXISTS (

    SELECT 1
    FROM public.permissoes_usuario
    WHERE usuario_id = v_admin
      AND permissao = 'Configurações:Editar'

  ) THEN

    RAISE EXCEPTION 'Permissao insuficiente'
      USING ERRCODE = '42501';

  END IF;

  IF p_usuario IS NULL
     OR p_auth_usuario IS NULL
     OR p_usuario = v_admin
     OR p_nome IS NULL
     OR char_length(btrim(p_nome)) NOT BETWEEN 3 AND 120
     OR coalesce(cardinality(p_filiais), 0)
        NOT BETWEEN 1 AND 200
     OR coalesce(cardinality(p_permissoes), 0)
        NOT BETWEEN 1 AND 32
  THEN

    RAISE EXCEPTION 'Cadastro invalido'
      USING ERRCODE = '22023';

  END IF;

  FOREACH v_filial IN ARRAY p_filiais LOOP

    IF v_filial IS NULL OR NOT EXISTS (

      SELECT 1
      FROM public.filiais f
      JOIN public.filiais_usuario fu
        ON fu.filial_id = f.id
      WHERE f.id = v_filial
        AND f.ativa IS TRUE
        AND fu.usuario_id = v_admin

    ) THEN

      RAISE EXCEPTION 'Filial nao autorizada'
        USING ERRCODE = '42501';

    END IF;

  END LOOP;

  FOREACH v_permissao IN ARRAY p_permissoes LOOP

    IF v_permissao IS NULL OR
       v_permissao NOT IN (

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

      )
    THEN

      RAISE EXCEPTION 'Permissao nao autorizada'
        USING ERRCODE = '42501';

    END IF;

  END LOOP;

  IF EXISTS (

    SELECT 1
    FROM public.perfis
    WHERE usuario_id = p_usuario

  ) OR EXISTS (

    SELECT 1
    FROM excelencia_identidades_privado_piloto.vinculos
    WHERE auth_usuario_id = p_auth_usuario

  ) THEN

    RAISE EXCEPTION 'Identidade ja cadastrada'
      USING ERRCODE = '23505';

  END IF;

  INSERT INTO auth.users(id)
  VALUES (p_usuario);

  INSERT INTO public.perfis(
    usuario_id, nome, administrador, ativo
  )
  VALUES (
    p_usuario, btrim(p_nome), false, true
  );

  INSERT INTO public.filiais_usuario(
    usuario_id, filial_id
  )
  SELECT DISTINCT p_usuario, f
  FROM unnest(p_filiais) AS f;

  INSERT INTO public.permissoes_usuario(
    usuario_id, permissao
  )
  SELECT DISTINCT p_usuario, p
  FROM unnest(p_permissoes) AS p;

  INSERT INTO
    excelencia_identidades_privado_piloto.vinculos(
      emissor,
      auth_usuario_id,
      usuario_operacional_id,
      ativo
    )
  VALUES (
    'excelencia-auth-piloto-20261204',
    p_auth_usuario,
    p_usuario,
    true
  );

  INSERT INTO public.auditoria(
    tabela,
    registro_id,
    acao,
    usuario_id,
    depois
  )
  VALUES (
    'perfis',
    p_usuario::text,
    'criacao_usuario',
    v_admin,
    jsonb_build_object(
      'nome', btrim(p_nome),
      'administrador', false,
      'filiais', p_filiais,
      'permissoes', p_permissoes
    )
  );

  RETURN p_usuario;

END;
$$;

REVOKE ALL ON FUNCTION
  excelencia_usuarios_privado_piloto.criar_usuario(
    uuid, uuid, text, uuid[], text[]
  )
FROM PUBLIC, anon, authenticated;
