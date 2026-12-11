
CREATE FUNCTION
  excelencia_usuarios_privado_piloto.consultar_usuarios()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE

  v_admin uuid := auth.uid();
  v_resultado jsonb;

BEGIN

  IF current_database() <> 'excelencia5_piloto'
  THEN
    RAISE EXCEPTION 'Banco nao autorizado'
      USING ERRCODE = '42501';
  END IF;

  IF v_admin IS NULL OR NOT EXISTS (

    SELECT 1
    FROM public.perfis p
    JOIN public.permissoes_usuario pe
      ON pe.usuario_id = p.usuario_id
    WHERE p.usuario_id = v_admin
      AND p.administrador IS TRUE
      AND p.ativo IS TRUE
      AND pe.permissao = 'Configurações:Visualizar'

  ) THEN

    RAISE EXCEPTION 'Consulta nao autorizada'
      USING ERRCODE = '42501';

  END IF;

  SELECT jsonb_build_object(

    'usuarios',

    coalesce((

      SELECT jsonb_agg(

        jsonb_build_object(

          'id', p.usuario_id,
          'nome', p.nome,
          'administrador', p.administrador,
          'ativo', p.ativo,
          'criadoEm', p.criado_em,

          'filiais', coalesce((

            SELECT jsonb_agg(fu.filial_id)
            FROM public.filiais_usuario fu
            WHERE fu.usuario_id = p.usuario_id

          ), '[]'::jsonb),

          'permissoes', coalesce((

            SELECT jsonb_agg(
              pu.permissao ORDER BY pu.permissao
            )
            FROM public.permissoes_usuario pu
            WHERE pu.usuario_id = p.usuario_id

          ), '[]'::jsonb)

        )

        ORDER BY p.administrador DESC, p.nome

      )

      FROM public.perfis p

      WHERE EXISTS (

        SELECT 1
        FROM public.filiais_usuario fu
        WHERE fu.usuario_id = p.usuario_id

      )

      AND NOT EXISTS (

        SELECT 1
        FROM public.filiais_usuario fu
        WHERE fu.usuario_id = p.usuario_id

        AND NOT EXISTS (

          SELECT 1
          FROM public.filiais_usuario fa
          WHERE fa.usuario_id = v_admin
            AND fa.filial_id = fu.filial_id

        )

      )

    ), '[]'::jsonb),

    'filiais',

    coalesce((

      SELECT jsonb_agg(

        jsonb_build_object(
          'id', f.id,
          'nome', f.nome,
          'codigo', f.codigo
        )

        ORDER BY f.nome

      )

      FROM public.filiais f

      JOIN public.filiais_usuario fu
        ON fu.filial_id = f.id

      WHERE fu.usuario_id = v_admin
        AND f.ativa IS TRUE

    ), '[]'::jsonb)

  )

  INTO v_resultado;

  RETURN v_resultado;

END;
$$;

REVOKE ALL ON FUNCTION
  excelencia_usuarios_privado_piloto.consultar_usuarios()
FROM PUBLIC, anon, authenticated;
