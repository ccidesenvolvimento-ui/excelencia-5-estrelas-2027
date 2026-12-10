
-- Candidato para homologacao no banco piloto.
-- Nao concede EXECUTE aos papeis da aplicacao.
-- O servidor confiavel deve validar o HMAC
-- e reconstruir o XLSX antes da confirmacao.

DO $$
BEGIN

  IF current_database() <> 'excelencia5_piloto' THEN
    RAISE EXCEPTION 'Banco nao autorizado';
  END IF;

END;
$$;

CREATE TABLE
excelencia_seguranca_privado_piloto.preparacoes (

  identificador text PRIMARY KEY
    CHECK (
      identificador ~ '^[a-f0-9]{32}$'
    ),

  usuario_id uuid NOT NULL
    REFERENCES auth.users(id),

  comprovante jsonb NOT NULL,

  resumo_lote text NOT NULL
    CHECK (
      resumo_lote ~ '^[a-f0-9]{64}$'
    ),

  criado_em timestamptz NOT NULL
    DEFAULT clock_timestamp(),

  expira_em timestamptz NOT NULL,

  consumido_em timestamptz,

  resultado jsonb,

  CHECK (
    jsonb_typeof(comprovante) = 'object'
  ),

  CHECK (
    expira_em > criado_em
    AND expira_em <=
      criado_em + interval '15 minutes'
  ),

  CHECK (
    (consumido_em IS NULL)
      = (resultado IS NULL)
  )

);

ALTER TABLE
excelencia_seguranca_privado_piloto.preparacoes
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
excelencia_seguranca_privado_piloto.preparacoes
FROM PUBLIC, anon, authenticated;

CREATE FUNCTION
excelencia_seguranca_privado_piloto.resumir_lote_interno(
  p_lote jsonb
)
RETURNS text
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = ''
AS $function$

  SELECT pg_catalog.encode(

    pg_catalog.sha256(

      pg_catalog.convert_to(
        p_lote::text,
        'UTF8'
      )

    ),

    'hex'

  );

$function$;

REVOKE ALL ON FUNCTION
excelencia_seguranca_privado_piloto.resumir_lote_interno(jsonb)
FROM PUBLIC, anon, authenticated;

CREATE FUNCTION
excelencia_seguranca_privado_piloto.registrar_preparacao(
  p_comprovante jsonb,
  p_lote jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$

DECLARE

  v_usuario uuid := auth.uid();

  v_id text;

  v_tipo text;

  v_filial uuid;

  v_agora timestamptz := clock_timestamp();

  v_emissao timestamptz;

  v_expiracao timestamptz;

BEGIN

  IF v_usuario IS NULL
    OR p_comprovante->>'usuarioId'
      IS DISTINCT FROM v_usuario::text
  THEN

    RAISE EXCEPTION 'Identidade divergente'
      USING ERRCODE = '42501';

  END IF;

  IF jsonb_typeof(p_comprovante)
      IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_lote)
      IS DISTINCT FROM 'object'
    OR p_comprovante->>'versao'
      IS DISTINCT FROM '1'
    OR COALESCE(
      p_comprovante->>'identificador', ''
    ) !~ '^[a-f0-9]{32}$'
    OR COALESCE(
      p_comprovante->>'assinatura', ''
    ) !~ '^[a-f0-9]{64}$'
    OR COALESCE(
      p_comprovante->>'sha256', ''
    ) !~ '^[a-f0-9]{64}$'
    OR COALESCE(
      p_comprovante->>'resumoRegistros', ''
    ) !~ '^[a-f0-9]{64}$'
    OR COALESCE(
      p_comprovante->>'resumoParticipantes', ''
    ) !~ '^[a-f0-9]{64}$'
    OR COALESCE(
      p_comprovante->>'emitidoEm', ''
    ) !~ '^[0-9]{13}$'
    OR COALESCE(
      p_comprovante->>'expiraEm', ''
    ) !~ '^[0-9]{13}$'
  THEN

    RAISE EXCEPTION 'Comprovante invalido';

  END IF;

  IF p_comprovante ? 'registros'
    OR p_comprovante ? 'participantes'
  THEN

    RAISE EXCEPTION
      'Comprovante contem dados indevidos';

  END IF;

  v_id := p_comprovante->>'identificador';

  v_tipo := p_comprovante->>'tipo';

  v_filial :=
    (p_comprovante->>'filialId')::uuid;

  IF v_tipo IS NULL
    OR v_tipo NOT IN (
      'acidentes',
      'advertencias'
    )
    OR public.pode_importar_tipo(v_tipo)
       IS DISTINCT FROM TRUE
    OR public.pode_ler_filial(v_filial)
       IS DISTINCT FROM TRUE
    OR NOT EXISTS (

      SELECT 1
      FROM public.permissoes_usuario p
      WHERE p.usuario_id = v_usuario
        AND p.permissao =
          'Importações:Visualizar'

    )
  THEN

    RAISE EXCEPTION 'Operacao nao autorizada'
      USING ERRCODE = '42501';

  END IF;

  IF p_comprovante->>'tipo'
      IS DISTINCT FROM p_lote->>'tipo'

    OR p_comprovante->>'empresaId'
      IS DISTINCT FROM p_lote->>'empresaId'

    OR p_comprovante->>'filialId'
      IS DISTINCT FROM p_lote->>'filialId'

    OR p_comprovante->>'competencia'
      IS DISTINCT FROM p_lote->>'competencia'

    OR p_comprovante->>'arquivoNome'
      IS DISTINCT FROM p_lote->>'arquivoNome'

    OR p_comprovante->>'sha256'
      IS DISTINCT FROM p_lote->>'sha256'

    OR p_comprovante->>'quantidade'
      IS DISTINCT FROM p_lote->>'quantidade'

    OR p_lote->>'somentePreparacao'
      IS DISTINCT FROM 'true'

    OR p_lote->>'gravacaoExecutada'
      IS DISTINCT FROM 'false'

    OR p_lote->>'fonteFechada'
      IS DISTINCT FROM 'false'

    OR p_lote->>'podeGravar'
      IS DISTINCT FROM 'false'

    OR jsonb_typeof(p_lote->'registros')
      IS DISTINCT FROM 'array'

    OR jsonb_typeof(p_lote->'participantes')
      IS DISTINCT FROM 'array'

  THEN

    RAISE EXCEPTION 'Lote divergente';

  END IF;

  IF jsonb_array_length(p_lote->'registros')
      > 10000

    OR jsonb_array_length(p_lote->'participantes')
      NOT BETWEEN 1 AND 10000

    OR jsonb_array_length(
      p_lote->'registros'
    )::text
      IS DISTINCT FROM
        p_comprovante->>'quantidade'

    OR jsonb_array_length(
      p_lote->'participantes'
    )::text
      IS DISTINCT FROM
        p_comprovante->>'totalParticipantes'

  THEN

    RAISE EXCEPTION 'Quantidade divergente';

  END IF;

  IF NOT EXISTS (

    SELECT 1

    FROM public.filiais f

    WHERE f.id = v_filial

      AND f.empresa_id::text =
        p_lote->>'empresaId'

      AND f.ativa IS TRUE

  ) THEN

    RAISE EXCEPTION 'Empresa ou filial invalida';

  END IF;

  v_emissao := pg_catalog.to_timestamp(

    (p_comprovante->>'emitidoEm')::bigint
      / 1000.0

  );

  v_expiracao := pg_catalog.to_timestamp(

    (p_comprovante->>'expiraEm')::bigint
      / 1000.0

  );

  IF v_emissao > v_agora

    OR v_expiracao <= v_agora

    OR v_expiracao - v_emissao
       <> interval '15 minutes'

  THEN

    RAISE EXCEPTION
      'Preparacao expirada ou temporalmente invalida';

  END IF;

  IF EXISTS (

    SELECT 1

    FROM
      excelencia_seguranca_privado_piloto.fontes_fechadas f

    WHERE f.empresa_id::text =
      p_lote->>'empresaId'

      AND f.filial_id = v_filial

      AND f.competencia::text =
        p_lote->>'competencia'

      AND f.tipo = v_tipo

  ) THEN

    RAISE EXCEPTION 'Fonte ja encerrada'
      USING ERRCODE = '23505';

  END IF;

  INSERT INTO
    excelencia_seguranca_privado_piloto.preparacoes (

      identificador,

      usuario_id,

      comprovante,

      resumo_lote,

      criado_em,

      expira_em

    )

  VALUES (

    v_id,

    v_usuario,

    p_comprovante,

    excelencia_seguranca_privado_piloto
      .resumir_lote_interno(p_lote),

    v_agora,

    v_expiracao

  );

  RETURN jsonb_build_object(

    'preparacaoId', v_id,

    'expiraEm', v_expiracao,

    'persistenciaConfirmada', true,

    'fonteFechada', false,

    'gravacaoExecutada', false

  );

END;
$function$;

REVOKE ALL ON FUNCTION
excelencia_seguranca_privado_piloto.registrar_preparacao(jsonb,jsonb)
FROM PUBLIC, anon, authenticated;

CREATE FUNCTION
excelencia_seguranca_privado_piloto.confirmar_preparacao(

  p_identificador text,

  p_comprovante jsonb,

  p_lote jsonb,

  p_declaracao boolean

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

  v_resultado jsonb;

BEGIN

  IF v_usuario IS NULL THEN

    RAISE EXCEPTION 'Identidade obrigatoria'
      USING ERRCODE = '42501';

  END IF;

  SELECT *

  INTO v_preparacao

  FROM
    excelencia_seguranca_privado_piloto.preparacoes

  WHERE identificador = p_identificador

  FOR UPDATE;

  IF NOT FOUND
    OR v_preparacao.usuario_id
      IS DISTINCT FROM v_usuario
  THEN

    RAISE EXCEPTION 'Preparacao nao autorizada'
      USING ERRCODE = '42501';

  END IF;

  IF v_preparacao.consumido_em IS NOT NULL
  THEN

    RAISE EXCEPTION 'Preparacao ja consumida'
      USING ERRCODE = '23505';

  END IF;

  IF clock_timestamp() >=
    v_preparacao.expira_em
  THEN

    RAISE EXCEPTION 'Preparacao expirada';

  END IF;

  IF p_declaracao IS DISTINCT FROM TRUE THEN

    RAISE EXCEPTION
      'Declaracao de fechamento obrigatoria';

  END IF;

  IF v_preparacao.comprovante
      IS DISTINCT FROM p_comprovante

    OR v_preparacao.resumo_lote
      IS DISTINCT FROM

        excelencia_seguranca_privado_piloto
          .resumir_lote_interno(p_lote)

  THEN

    RAISE EXCEPTION 'Preparacao adulterada';

  END IF;

  -- Serializar o fechamento com o mecanismo
  -- ja homologado anteriormente.

  PERFORM pg_catalog.pg_advisory_xact_lock(

    pg_catalog.hashtextextended(
      'excelencia2027:seguranca:fechamento',
      0
    )

  );

  -- Evitar ignorar ocorrencias preexistentes
  -- sem comprovante de fechamento.

  LOCK TABLE public.penalizacoes_seguranca
    IN SHARE ROW EXCLUSIVE MODE;

  IF EXISTS (

    SELECT 1

    FROM public.penalizacoes_seguranca p

    JOIN public.colaboradores c
      ON c.id = p.colaborador_id

    WHERE c.empresa_id::text =
      p_lote->>'empresaId'

      AND c.filial_id::text =
        p_lote->>'filialId'

      AND p.competencia::text =
        p_lote->>'competencia'

      AND NOT EXISTS (

        SELECT 1

        FROM
          excelencia_seguranca_privado_piloto.fontes_fechadas f

        WHERE f.importacao_id =
          p.importacao_id

          AND f.empresa_id = c.empresa_id

          AND f.filial_id = c.filial_id

          AND f.competencia = p.competencia

      )

  ) THEN

    RAISE EXCEPTION
      'Penalizacoes preexistentes sem comprovante';

  END IF;

  IF clock_timestamp() >=
    v_preparacao.expira_em
  THEN

    RAISE EXCEPTION 'Preparacao expirada';

  END IF;

  v_resultado :=

    excelencia_seguranca_privado_piloto
      .confirmar_fonte_interna(

        (p_lote->>'empresaId')::uuid,

        (p_lote->>'filialId')::uuid,

        (p_lote->>'competencia')::date,

        p_lote->>'tipo',

        p_lote->>'arquivoNome',

        p_lote->>'sha256',

        p_lote->'registros',

        p_lote->'participantes',

        true

      );

  v_resultado := v_resultado ||

    jsonb_build_object(

      'preparacaoId', p_identificador,

      'preparacaoConsumida', true,

      'gravacaoExecutada', true

    );

  UPDATE
    excelencia_seguranca_privado_piloto.preparacoes

  SET

    consumido_em = clock_timestamp(),

    resultado = v_resultado

  WHERE identificador = p_identificador;

  RETURN v_resultado;

END;
$function$;

REVOKE ALL ON FUNCTION
excelencia_seguranca_privado_piloto.confirmar_preparacao(text,jsonb,jsonb,boolean)
FROM PUBLIC, anon, authenticated;

CREATE FUNCTION
excelencia_seguranca_privado_piloto.conciliar_preparacao(
  p_identificador text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$

DECLARE

  v_preparacao
    excelencia_seguranca_privado_piloto.preparacoes%ROWTYPE;

BEGIN

  IF auth.uid() IS NULL THEN

    RAISE EXCEPTION 'Identidade obrigatoria'
      USING ERRCODE = '42501';

  END IF;

  SELECT *

  INTO v_preparacao

  FROM
    excelencia_seguranca_privado_piloto.preparacoes

  WHERE identificador = p_identificador

    AND usuario_id = auth.uid();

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

      WHERE p.usuario_id = auth.uid()

        AND p.permissao =
          'Importações:Visualizar'

    )

  THEN

    RAISE EXCEPTION 'Operacao nao autorizada'
      USING ERRCODE = '42501';

  END IF;

  IF v_preparacao.consumido_em IS NOT NULL
  THEN

    RETURN v_preparacao.resultado ||

      jsonb_build_object(

        'estado', 'confirmada',

        'resultadoDefinitivo', true,

        'permiteReenvio', false

      );

  END IF;

  RETURN jsonb_build_object(

    'preparacaoId', p_identificador,

    'estado',

      CASE

        WHEN clock_timestamp() >=
          v_preparacao.expira_em

        THEN 'expirada'

        ELSE 'pendente'

      END,

    'resultadoDefinitivo', false,

    'permiteReenvio', false

  );

END;
$function$;

REVOKE ALL ON FUNCTION
excelencia_seguranca_privado_piloto.conciliar_preparacao(text)
FROM PUBLIC, anon, authenticated;
