BEGIN;

DO $$
BEGIN

  IF current_database() <> 'excelencia5_piloto' THEN
    RAISE EXCEPTION 'Banco nao autorizado';
  END IF;

END;
$$;

-- Impede que outras rotinas reativem um perfil
-- que ja possui registro de exclusao logica.

CREATE FUNCTION
  excelencia_usuarios_privado_piloto
    .proteger_usuario_excluido()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN

  IF NEW.ativo IS TRUE AND EXISTS (
    SELECT 1
    FROM excelencia_usuarios_privado_piloto.exclusoes e
    WHERE e.usuario_id = NEW.usuario_id
  ) THEN

    RAISE EXCEPTION
      'Usuario excluido nao pode ser reativado'
      USING ERRCODE = '42501';

  END IF;

  RETURN NEW;

END;
$$;

REVOKE ALL ON FUNCTION
  excelencia_usuarios_privado_piloto
    .proteger_usuario_excluido()
FROM PUBLIC, anon, authenticated,
  excelencia_usuarios_gateway_piloto,
  excelencia_usuarios_login_piloto;

ALTER FUNCTION
  excelencia_usuarios_privado_piloto
    .proteger_usuario_excluido()
OWNER TO excelencia_usuarios_owner_piloto;

CREATE TRIGGER proteger_usuario_excluido
BEFORE INSERT OR UPDATE OF ativo, usuario_id
ON public.perfis
FOR EACH ROW
EXECUTE FUNCTION
  excelencia_usuarios_privado_piloto
    .proteger_usuario_excluido();

COMMIT;
