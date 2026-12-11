
CREATE ROLE excelencia_usuarios_owner_piloto
  NOLOGIN NOINHERIT NOSUPERUSER
  NOCREATEDB NOCREATEROLE
  NOREPLICATION NOBYPASSRLS;

GRANT USAGE ON SCHEMA
  public,
  auth,
  excelencia_identidades_privado_piloto,
  excelencia_usuarios_privado_piloto
TO excelencia_usuarios_owner_piloto;

GRANT EXECUTE ON FUNCTION auth.uid()
TO excelencia_usuarios_owner_piloto;

GRANT SELECT ON
  public.perfis,
  public.filiais,
  public.filiais_usuario,
  public.permissoes_usuario
TO excelencia_usuarios_owner_piloto;

GRANT SELECT (id), INSERT (id)
ON auth.users
TO excelencia_usuarios_owner_piloto;

GRANT INSERT ON
  public.perfis,
  public.filiais_usuario,
  public.permissoes_usuario,
  public.auditoria
TO excelencia_usuarios_owner_piloto;

GRANT SELECT, INSERT ON
  excelencia_identidades_privado_piloto.vinculos
TO excelencia_usuarios_owner_piloto;

GRANT SELECT, INSERT, UPDATE ON
  excelencia_usuarios_privado_piloto.solicitacoes
TO excelencia_usuarios_owner_piloto;

DO $$
DECLARE
  t text;
BEGIN

  FOREACH t IN ARRAY ARRAY[
    'public.perfis',
    'public.filiais',
    'public.filiais_usuario',
    'public.permissoes_usuario',
    'auth.users',
    'excelencia_identidades_privado_piloto.vinculos',
    'excelencia_usuarios_privado_piloto.solicitacoes'
  ] LOOP

    EXECUTE format(
      'CREATE POLICY usuarios_owner_consulta
       ON %s FOR SELECT
       TO excelencia_usuarios_owner_piloto
       USING (true)', t
    );

  END LOOP;

  FOREACH t IN ARRAY ARRAY[
    'public.perfis',
    'public.filiais_usuario',
    'public.permissoes_usuario',
    'public.auditoria',
    'auth.users',
    'excelencia_identidades_privado_piloto.vinculos',
    'excelencia_usuarios_privado_piloto.solicitacoes'
  ] LOOP

    EXECUTE format(
      'CREATE POLICY usuarios_owner_insercao
       ON %s FOR INSERT
       TO excelencia_usuarios_owner_piloto
       WITH CHECK (true)', t
    );

  END LOOP;

END;
$$;

CREATE POLICY usuarios_owner_atualizacao
ON excelencia_usuarios_privado_piloto.solicitacoes
FOR UPDATE
TO excelencia_usuarios_owner_piloto
USING (true)
WITH CHECK (true);

ALTER FUNCTION
  excelencia_usuarios_privado_piloto.criar_usuario(
    uuid,uuid,text,uuid[],text[]
  )
OWNER TO excelencia_usuarios_owner_piloto;

ALTER FUNCTION
  excelencia_usuarios_privado_piloto.consultar_usuarios()
OWNER TO excelencia_usuarios_owner_piloto;

ALTER FUNCTION
  excelencia_usuarios_privado_piloto.validar_gestor()
OWNER TO excelencia_usuarios_owner_piloto;

ALTER FUNCTION
  excelencia_usuarios_privado_piloto.reservar_cadastro(
    uuid,uuid,text,text,uuid[],text[]
  )
OWNER TO excelencia_usuarios_owner_piloto;

ALTER FUNCTION
  excelencia_usuarios_privado_piloto.registrar_resultado_auth(
    uuid,uuid,text
  )
OWNER TO excelencia_usuarios_owner_piloto;

ALTER FUNCTION
  excelencia_usuarios_privado_piloto.concluir_cadastro(uuid)
OWNER TO excelencia_usuarios_owner_piloto;
