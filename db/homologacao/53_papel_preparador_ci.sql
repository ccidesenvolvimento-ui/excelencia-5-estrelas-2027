-- EXCELENCIA 2027 - 12Z.13.4.9
-- SOMENTE CI DESCARTAVEL.
-- NAO EXECUTAR NO CLOUD OU SERVIDOR CORPORATIVO.
-- Papel NOLOGIN, sem credencial de aplicacao.
BEGIN;

DO $$
BEGIN
  IF current_database() <> 'excelencia5_homologacao'
     OR current_user <> 'excelencia5_app'
     OR current_setting(
       'excelencia.ci_descartavel', true
     ) IS DISTINCT FROM 'true'
  THEN
    RAISE EXCEPTION 'Banco de CI incorreto';
  END IF;
END $$;

CREATE ROLE excelencia_notas_preparador_ci
  NOLOGIN NOINHERIT;

GRANT USAGE ON SCHEMA public
TO excelencia_notas_preparador_ci;

GRANT INSERT ON TABLE public.preparacoes_notas
TO excelencia_notas_preparador_ci;

-- Necessario apenas para RETURNING identificador.
GRANT SELECT (identificador)
ON TABLE public.preparacoes_notas
TO excelencia_notas_preparador_ci;

GRANT EXECUTE ON FUNCTION
  public.registrar_preparacao_notas_interna(jsonb)
TO excelencia_notas_preparador_ci;

-- A RLS permanece ativada.
-- Somente o papel restrito pode registrar preparacoes
-- ainda validas e sem campos de consumo.
CREATE POLICY preparacoes_registro_interno_ci
ON public.preparacoes_notas
FOR INSERT
TO excelencia_notas_preparador_ci
WITH CHECK (
  consumido_em IS NULL
  AND importacao_id IS NULL
  AND criado_em <= statement_timestamp()
  AND expira_em > statement_timestamp()
);

COMMIT;
