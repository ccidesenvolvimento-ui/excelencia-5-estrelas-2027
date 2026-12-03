-- EXCELENCIA 2027 - ETAPA 12Z.13.4.18.1
-- EXCLUSIVAMENTE POSTGRESQL DESCARTAVEL DO CI.
-- NAO APLICAR EM PRODUCAO.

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

CREATE ROLE excelencia_preparador_executor_ci
  NOLOGIN NOINHERIT NOSUPERUSER
  NOCREATEDB NOCREATEROLE
  NOREPLICATION NOBYPASSRLS;

GRANT USAGE ON SCHEMA public
TO excelencia_preparador_executor_ci;

GRANT INSERT (
  identificador,
  usuario_id,
  tipo,
  arquivo_nome,
  sha256,
  resumo_registros,
  assinatura_vinculo,
  quantidade,
  criado_em,
  expira_em
)
ON public.preparacoes_notas
TO excelencia_preparador_executor_ci;

-- Somente o executor da funcao passa pela
-- politica de insercao de preparacoes.

ALTER POLICY preparacoes_registro_interno_ci
ON public.preparacoes_notas
TO excelencia_preparador_executor_ci;

-- Nenhuma escrita direta pelo papel operacional.

REVOKE INSERT ON public.preparacoes_notas
FROM excelencia_notas_preparador_ci;

-- A funcao permanece com a mesma assinatura
-- para preservar o gateway ja homologado.

ALTER FUNCTION
  public.registrar_preparacao_notas_interna(jsonb)
OWNER TO excelencia_preparador_executor_ci;

ALTER FUNCTION
  public.registrar_preparacao_notas_interna(jsonb)
SECURITY DEFINER;

REVOKE ALL ON FUNCTION
  public.registrar_preparacao_notas_interna(jsonb)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.registrar_preparacao_notas_interna(jsonb)
TO excelencia_notas_preparador_ci;

COMMIT;
