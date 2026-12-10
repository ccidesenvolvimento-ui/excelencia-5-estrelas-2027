DO $$
BEGIN
  IF current_database() <> 'excelencia5_piloto' THEN
    RAISE EXCEPTION 'Banco nao autorizado';
  END IF;
END;
$$;

CREATE FUNCTION
excelencia_seguranca_privado_piloto.recuperar_preparacao(
  p_identificador text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE

  v_usuario uuid := auth.uid();

  v_preparacao
    excelencia_seguranca_privado_piloto.preparacoes%ROWTYPE;

BEGIN

  IF v_usuario IS NULL
    OR p_identificador IS NULL
    OR p_identificador !~ '^[a-f0-9]{32}$'
  THEN
    RAISE EXCEPTION 'Preparacao nao autorizada'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_preparacao

  FROM excelencia_seguranca_privado_piloto.preparacoes

  WHERE identificador = p_identificador
    AND usuario_id = v_usuario;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Preparacao nao autorizada'
      USING ERRCODE = '42501';
  END IF;

  IF public.pode_importar_tipo(
    v_preparacao.comprovante->>'tipo'
  ) IS DISTINCT FROM TRUE

  OR public.pode_ler_filial(
    (v_preparacao.comprovante->>'filialId')::uuid
  ) IS DISTINCT FROM TRUE

  OR NOT EXISTS (

    SELECT 1

    FROM public.permissoes_usuario p

    WHERE p.usuario_id = v_usuario

      AND p.permissao = 'Importações:Visualizar'

  ) THEN

    RAISE EXCEPTION 'Operacao nao autorizada'
      USING ERRCODE = '42501';

  END IF;

  IF v_preparacao.consumido_em IS NOT NULL THEN

    RAISE EXCEPTION 'Preparacao ja consumida'
      USING ERRCODE = '23505';

  END IF;

  IF clock_timestamp() >= v_preparacao.expira_em THEN

    RAISE EXCEPTION 'Preparacao expirada'
      USING ERRCODE = '22023';

  END IF;

  RETURN v_preparacao.comprovante;

END;
$function$;

REVOKE ALL ON FUNCTION
excelencia_seguranca_privado_piloto.recuperar_preparacao(text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
excelencia_seguranca_privado_piloto.recuperar_preparacao(text)
TO excelencia_notas_confirmador_piloto;
