
CREATE ROLE excelencia_usuarios_gateway_piloto
  NOLOGIN
  NOINHERIT
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  NOREPLICATION
  NOBYPASSRLS;

GRANT USAGE ON SCHEMA
  excelencia_usuarios_privado_piloto
TO excelencia_usuarios_gateway_piloto;

GRANT EXECUTE ON FUNCTION
  excelencia_usuarios_privado_piloto.criar_usuario(
    uuid, uuid, text, uuid[], text[]
  )
TO excelencia_usuarios_gateway_piloto;

GRANT EXECUTE ON FUNCTION
  excelencia_usuarios_privado_piloto.consultar_usuarios()
TO excelencia_usuarios_gateway_piloto;
