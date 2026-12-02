-- EXCELENCIA 2027 - ETAPA 12Z.13.4.8
-- CANDIDATA EXCLUSIVA DE HOMOLOGACAO.
-- NAO APLICAR NO CLOUD OU PRODUCAO.
--
-- O chamador confiavel deve verificar:
-- sessao, autorizacao, XLSX, HMAC e prazo.
--
-- SECURITY INVOKER nao eleva privilegios.
-- Sem permissao para anon/authenticated.
-- A funcao NAO autoriza confirmacao de notas.

BEGIN;

CREATE FUNCTION
  public.registrar_preparacao_notas_interna(
    p_registro jsonb
  )
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF p_registro IS NULL
     OR pg_catalog.jsonb_typeof(p_registro)
        <> 'object'
     OR pg_catalog.jsonb_typeof(
       p_registro->'quantidade'
     ) <> 'number'
     OR p_registro->>'identificador' IS NULL
     OR p_registro->>'usuario_id' IS NULL
     OR p_registro->>'tipo' IS NULL
     OR p_registro->>'arquivo_nome' IS NULL
     OR p_registro->>'sha256' IS NULL
     OR p_registro->>'resumo_registros' IS NULL
     OR p_registro->>'assinatura_vinculo' IS NULL
     OR p_registro->>'criado_em' IS NULL
     OR p_registro->>'expira_em' IS NULL
     OR p_registro ? 'consumido_em'
     OR p_registro ? 'importacao_id'
  THEN
    RAISE EXCEPTION
      'Preparacao invalida'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.preparacoes_notas (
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
  VALUES (
    p_registro->>'identificador',
    (p_registro->>'usuario_id')::uuid,
    p_registro->>'tipo',
    p_registro->>'arquivo_nome',
    p_registro->>'sha256',
    p_registro->>'resumo_registros',
    p_registro->>'assinatura_vinculo',
    (p_registro->>'quantidade')::integer,
    (p_registro->>'criado_em')::timestamptz,
    (p_registro->>'expira_em')::timestamptz
  );

  -- O INSERT precisa ter sucesso antes do retorno.
  -- Evita SELECT e politica RLS de leitura.
  RETURN p_registro->>'identificador';
END;
$$;

REVOKE ALL ON FUNCTION
  public.registrar_preparacao_notas_interna(jsonb)
FROM PUBLIC, anon, authenticated;

COMMIT;
