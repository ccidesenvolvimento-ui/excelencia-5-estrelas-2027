-- EXCELENCIA 2027 - ETAPA 12Z.13.4.15
-- SOMENTE CI DESCARTAVEL.
-- Nenhuma credencial ou papel de producao.

BEGIN;

DO $$
BEGIN
  IF current_database() <> 'excelencia5_homologacao'
     OR current_user <> 'excelencia5_app'
     OR current_setting(
       'excelencia.ci_descartavel', true
     ) IS DISTINCT FROM 'true'
  THEN
    RAISE EXCEPTION 'Banco descartavel obrigatorio';
  END IF;
END $$;

CREATE ROLE excelencia_notas_executor_ci
  NOLOGIN NOINHERIT NOSUPERUSER
  NOCREATEDB NOCREATEROLE
  NOREPLICATION NOBYPASSRLS;

CREATE ROLE excelencia_notas_confirmador_ci
  NOLOGIN NOINHERIT NOSUPERUSER
  NOCREATEDB NOCREATEROLE
  NOREPLICATION NOBYPASSRLS;

CREATE SCHEMA excelencia_notas_privado_ci
  AUTHORIZATION excelencia_notas_executor_ci;

REVOKE ALL ON SCHEMA excelencia_notas_privado_ci
FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA
  excelencia_notas_privado_ci
TO excelencia_notas_confirmador_ci;

GRANT USAGE ON SCHEMA public, auth
TO excelencia_notas_executor_ci;

GRANT EXECUTE ON FUNCTION auth.uid()
TO excelencia_notas_executor_ci;

GRANT EXECUTE ON FUNCTION
  public.pode_importar_tipo(text)
TO excelencia_notas_executor_ci;

GRANT SELECT ON public.preparacoes_notas
TO excelencia_notas_executor_ci;

GRANT UPDATE (consumido_em, importacao_id)
ON public.preparacoes_notas
TO excelencia_notas_executor_ci;

CREATE POLICY preparacoes_leitura_confirmador_ci
ON public.preparacoes_notas
FOR SELECT
TO excelencia_notas_executor_ci
USING (
  usuario_id = auth.uid()
);

CREATE POLICY preparacoes_consumo_confirmador_ci
ON public.preparacoes_notas
FOR UPDATE
TO excelencia_notas_executor_ci
USING (
  usuario_id = auth.uid()
  AND consumido_em IS NULL
  AND importacao_id IS NULL
)
WITH CHECK (
  usuario_id = auth.uid()
  AND consumido_em IS NOT NULL
  AND importacao_id IS NOT NULL
  AND consumido_em < expira_em
);

GRANT EXECUTE ON FUNCTION
  public.confirmar_importacao_notas_pilares(
    text,jsonb,text,text
  )
TO excelencia_notas_executor_ci;

-- Transferir a candidata para um schema nao publico.
-- Seu proprietario nao possui BYPASSRLS nem login.

ALTER FUNCTION public.confirmar_preparacao_notas_interna(
  text,text,jsonb,text,text,text,text
)
SET SCHEMA excelencia_notas_privado_ci;

ALTER FUNCTION
  excelencia_notas_privado_ci.confirmar_preparacao_notas_interna(
    text,text,jsonb,text,text,text,text
  )
OWNER TO excelencia_notas_executor_ci;

ALTER FUNCTION
  excelencia_notas_privado_ci.confirmar_preparacao_notas_interna(
    text,text,jsonb,text,text,text,text
  )
SECURITY DEFINER;

REVOKE ALL ON FUNCTION
  excelencia_notas_privado_ci.confirmar_preparacao_notas_interna(
    text,text,jsonb,text,text,text,text
  )
FROM PUBLIC, anon, authenticated,
  excelencia_notas_preparador_ci;

GRANT EXECUTE ON FUNCTION
  excelencia_notas_privado_ci.confirmar_preparacao_notas_interna(
    text,text,jsonb,text,text,text,text
  )
TO excelencia_notas_confirmador_ci;

COMMIT;
