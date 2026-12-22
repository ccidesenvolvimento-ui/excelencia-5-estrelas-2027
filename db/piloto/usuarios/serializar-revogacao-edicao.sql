-- Candidata EUL.03.05: NÃO aplicar no operacional sem revisão e autorização.
-- Mesma chave transacional da edição e alteração de situação.
-- Triggers por instrução: obtêm a exclusão antes de modificar/lockar linhas.
BEGIN;
DO $$ BEGIN
  IF current_database() <> 'excelencia5_piloto' THEN
    RAISE EXCEPTION 'Banco nao autorizado';
  END IF;
END $$;
CREATE FUNCTION excelencia_usuarios_privado_piloto.serializar_autorizacao()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(2027,151131);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION excelencia_usuarios_privado_piloto.serializar_autorizacao() FROM PUBLIC, anon, authenticated, excelencia_usuarios_gateway_piloto, excelencia_usuarios_login_piloto;
CREATE TRIGGER serializar_autorizacao BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.perfis
FOR EACH STATEMENT EXECUTE FUNCTION excelencia_usuarios_privado_piloto.serializar_autorizacao();
CREATE TRIGGER serializar_autorizacao BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.filiais_usuario
FOR EACH STATEMENT EXECUTE FUNCTION excelencia_usuarios_privado_piloto.serializar_autorizacao();
CREATE TRIGGER serializar_autorizacao BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.permissoes_usuario
FOR EACH STATEMENT EXECUTE FUNCTION excelencia_usuarios_privado_piloto.serializar_autorizacao();
CREATE TRIGGER serializar_autorizacao BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.filiais
FOR EACH STATEMENT EXECUTE FUNCTION excelencia_usuarios_privado_piloto.serializar_autorizacao();
CREATE TRIGGER serializar_autorizacao BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON excelencia_identidades_privado_piloto.vinculos
FOR EACH STATEMENT EXECUTE FUNCTION excelencia_usuarios_privado_piloto.serializar_autorizacao();
COMMIT;
