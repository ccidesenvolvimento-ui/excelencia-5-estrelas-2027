-- EXCELENCIA 2027 - ETAPA 12Z.13.4.14
-- CANDIDATA EXCLUSIVA PARA HOMOLOGACAO.
-- NAO APLICAR EM PRODUCAO OU SUPABASE CLOUD.
-- Nenhum GRANT de EXECUTE nesta etapa.
-- O servidor deve reconstruir e validar o vinculo
-- de integridade a partir do XLSX reenviado.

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

CREATE FUNCTION public.confirmar_preparacao_notas_interna(
  p_identificador text,
  p_tipo text,
  p_registros jsonb,
  p_arquivo_nome text,
  p_sha256 text,
  p_resumo_registros text,
  p_assinatura_vinculo text
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_usuario uuid;
  v_preparacao public.preparacoes_notas%ROWTYPE;
  v_resultado jsonb;
  v_importacao uuid;
  v_consumido_em timestamptz;
  v_linhas integer;
BEGIN
  v_usuario := auth.uid();

  IF v_usuario IS NULL THEN
    RAISE EXCEPTION 'Confirmacao nao autorizada'
      USING ERRCODE = '42501';
  END IF;

  IF p_tipo IS NULL
     OR p_tipo NOT IN (
       'produtividade',
       'dirigibilidade',
       'jornada',
       'treinamentos'
     )
     OR public.pode_importar_tipo(p_tipo)
       IS DISTINCT FROM true
  THEN
    RAISE EXCEPTION 'Importacao nao autorizada'
      USING ERRCODE = '42501';
  END IF;

  IF p_identificador IS NULL
     OR p_identificador !~ '^[a-f0-9]{32}$'
     OR p_sha256 IS NULL
     OR p_sha256 !~ '^[a-f0-9]{64}$'
     OR p_resumo_registros IS NULL
     OR p_resumo_registros !~ '^[a-f0-9]{64}$'
     OR p_assinatura_vinculo IS NULL
     OR p_assinatura_vinculo !~ '^[a-f0-9]{64}$'
     OR p_arquivo_nome IS NULL
     OR p_registros IS NULL
     OR jsonb_typeof(p_registros)
       IS DISTINCT FROM 'array'
  THEN
    RAISE EXCEPTION 'Preparacao invalida'
      USING ERRCODE = '22023';
  END IF;

  IF jsonb_array_length(p_registros)
     NOT BETWEEN 1 AND 10000
  THEN
    RAISE EXCEPTION 'Quantidade invalida'
      USING ERRCODE = '22023';
  END IF;

  -- Mesmo identificador nao pode ser consumido
  -- simultaneamente por duas transacoes.
  SELECT *
  INTO v_preparacao
  FROM public.preparacoes_notas
  WHERE identificador = p_identificador
    AND usuario_id = v_usuario
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Preparacao indisponivel'
      USING ERRCODE = '42501';
  END IF;

  IF v_preparacao.consumido_em IS NOT NULL
     OR v_preparacao.importacao_id IS NOT NULL
  THEN
    RAISE EXCEPTION 'Preparacao ja consumida'
      USING ERRCODE = '23505';
  END IF;

  IF v_preparacao.expira_em <= clock_timestamp()
     OR v_preparacao.criado_em > clock_timestamp()
  THEN
    RAISE EXCEPTION 'Preparacao expirada ou invalida'
      USING ERRCODE = '22023';
  END IF;

  IF v_preparacao.tipo
       IS DISTINCT FROM p_tipo
     OR v_preparacao.arquivo_nome
       IS DISTINCT FROM p_arquivo_nome
     OR v_preparacao.sha256::text
       IS DISTINCT FROM p_sha256
     OR v_preparacao.resumo_registros::text
       IS DISTINCT FROM p_resumo_registros
     OR v_preparacao.assinatura_vinculo::text
       IS DISTINCT FROM p_assinatura_vinculo
     OR v_preparacao.quantidade
       IS DISTINCT FROM jsonb_array_length(p_registros)
  THEN
    RAISE EXCEPTION 'Integridade divergente'
      USING ERRCODE = '22023';
  END IF;

  -- A RPC anterior continua verificando autorizacao,
  -- filiais, categorias historicas e duplicidades.
  v_resultado :=
    public.confirmar_importacao_notas_pilares(
      p_tipo,
      p_registros,
      p_arquivo_nome,
      p_sha256
    );

  IF (v_resultado->>'gravacaoExecutada')::boolean
       IS DISTINCT FROM true
     OR (v_resultado->>'inseridos')::integer
       IS DISTINCT FROM v_preparacao.quantidade
  THEN
    RAISE EXCEPTION 'Confirmacao inconsistente';
  END IF;

  v_importacao :=
    (v_resultado->>'importacaoId')::uuid;

  IF v_importacao IS NULL THEN
    RAISE EXCEPTION 'Importacao nao identificada';
  END IF;

  v_consumido_em := clock_timestamp();

  -- Se expirar durante a RPC, toda a operacao falha.
  IF v_consumido_em >= v_preparacao.expira_em THEN
    RAISE EXCEPTION 'Preparacao expirada durante confirmacao'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.preparacoes_notas
  SET consumido_em = v_consumido_em,
      importacao_id = v_importacao
  WHERE identificador = p_identificador
    AND usuario_id = v_usuario
    AND consumido_em IS NULL
    AND importacao_id IS NULL
    AND expira_em > v_consumido_em;

  GET DIAGNOSTICS v_linhas = ROW_COUNT;

  IF v_linhas <> 1 THEN
    RAISE EXCEPTION 'Consumo transacional inconsistente';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'preparacaoId', p_identificador,
    'importacaoId', v_importacao,
    'inseridos', v_preparacao.quantidade,
    'preparacaoConsumida', true,
    'gravacaoExecutada', true
  );
END;
$$;

REVOKE ALL ON FUNCTION
  public.confirmar_preparacao_notas_interna(
    text,text,jsonb,text,text,text,text
  )
FROM PUBLIC, anon, authenticated;

COMMIT;
