-- Programa Excelencia 5 Estrelas 2027
-- Confirmacao transacional da RH0034.
-- NAO aplicar em ambiente corporativo sem homologacao.
-- Entrada: registros previamente validados pelo backend.
-- Independente da previa: revalida identidade, filial e duplicidades.

BEGIN;

CREATE FUNCTION public.confirmar_importacao_rh0034(
  p_registros jsonb,
  p_arquivo_nome text,
  p_sha256 text
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_usuario uuid;
  v_importacao uuid;
  v_linha jsonb;
  v_empresa uuid;
  v_filial uuid;
  v_existente public.colaboradores%ROWTYPE;
  v_id uuid;
  v_matricula text;
  v_nome text;
  v_funcao text;
  v_secao text;
  v_situacao text;
  v_coligada text;
  v_codigo_filial text;
  v_chave text;
  v_vistos text[] := ARRAY[]::text[];
  v_inseridos integer := 0;
  v_atualizados integer := 0;
  v_inalterados integer := 0;
  v_quantidade integer;
BEGIN
  v_usuario := auth.uid();

  IF v_usuario IS NULL
     OR NOT public.pode_importar_tipo('rh0034') THEN
    RAISE EXCEPTION 'Importacao RH0034 nao autorizada'
      USING ERRCODE = '42501';
  END IF;

  IF p_registros IS NULL
     OR jsonb_typeof(p_registros) <> 'array'
     OR jsonb_array_length(p_registros) NOT BETWEEN 1 AND 10000
     OR p_arquivo_nome IS NULL
     OR length(btrim(p_arquivo_nome)) NOT BETWEEN 1 AND 200
     OR p_sha256 IS NULL
     OR p_sha256 !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Lote RH0034 invalido'
      USING ERRCODE = '22023';
  END IF;

  -- Serializa confirmacoes concorrentes desta funcionalidade.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('excelencia2027:rh0034:confirmacao')
  );

  IF EXISTS (
    SELECT 1
    FROM public.importacoes
    WHERE tipo = 'rh0034'
      AND sha256 = p_sha256
      AND estado = 'confirmada'
  ) THEN
    RAISE EXCEPTION 'Arquivo RH0034 ja confirmado'
      USING ERRCODE = '23505';
  END IF;

  v_quantidade := jsonb_array_length(p_registros);

  INSERT INTO public.importacoes (
    tipo, arquivo_nome, sha256, estado,
    total_linhas, criado_por
  )
  VALUES (
    'rh0034', btrim(p_arquivo_nome), p_sha256,
    'validando', v_quantidade, v_usuario
  )
  RETURNING id INTO v_importacao;

  FOR v_linha IN
    SELECT value
    FROM jsonb_array_elements(p_registros)
  LOOP
    IF jsonb_typeof(v_linha) <> 'object' THEN
      RAISE EXCEPTION 'Registro RH0034 invalido'
        USING ERRCODE = '22023';
    END IF;

    v_coligada := btrim(v_linha->>'coligada');
    v_codigo_filial := btrim(v_linha->>'filial');
    v_matricula := btrim(v_linha->>'chapa');
    v_nome := btrim(v_linha->>'nome');
    v_funcao := btrim(COALESCE(v_linha->>'funcao', ''));
    v_secao := btrim(COALESCE(v_linha->>'secao', ''));
    v_situacao := btrim(COALESCE(v_linha->>'situacao', ''));

    IF v_coligada IS NULL OR v_coligada = ''
       OR v_codigo_filial IS NULL OR v_codigo_filial = ''
       OR v_matricula IS NULL OR v_matricula = ''
       OR v_nome IS NULL OR v_nome = ''
       OR greatest(
         length(v_coligada),
         length(v_codigo_filial),
         length(v_matricula),
         length(v_nome),
         length(v_funcao),
         length(v_secao),
         length(v_situacao)
       ) > 200 THEN
      RAISE EXCEPTION 'Campos RH0034 invalidos'
        USING ERRCODE = '22023';
    END IF;

    -- Identifica filial exata, vinculada a coligada ativa.
    SELECT e.id, f.id
    INTO STRICT v_empresa, v_filial
    FROM public.empresas e
    JOIN public.filiais f ON f.empresa_id = e.id
    WHERE e.codigo = v_coligada
      AND f.codigo = v_codigo_filial
      AND f.ativa IS TRUE;

    IF NOT public.pode_ler_filial(v_filial) THEN
      RAISE EXCEPTION 'Filial RH0034 nao autorizada'
        USING ERRCODE = '42501';
    END IF;

    v_chave := v_empresa::text || ':' || v_matricula;

    IF v_chave = ANY(v_vistos) THEN
      RAISE EXCEPTION 'Matricula duplicada no lote'
        USING ERRCODE = '23505';
    END IF;

    v_vistos := pg_catalog.array_append(v_vistos, v_chave);

    -- SECURITY DEFINER consegue detectar registros ocultos pela RLS.
    -- Um cadastro existente em outra filial nunca pode ser sobrescrito.
    SELECT *
    INTO v_existente
    FROM public.colaboradores
    WHERE empresa_id = v_empresa
      AND matricula = v_matricula
    FOR UPDATE;

    IF FOUND THEN
      IF v_existente.filial_id IS NULL
         OR NOT public.pode_ler_filial(v_existente.filial_id) THEN
        RAISE EXCEPTION 'Cadastro existente fora do escopo'
          USING ERRCODE = '42501';
      END IF;

      -- Nao mudar funcao de colaborador com classificacao manual:
      -- exige revisao explicita para evitar conflito de categoria.
      IF v_existente.categorizacao_status = 'manual'
         AND btrim(COALESCE(v_existente.funcao, '')) <> v_funcao THEN
        RAISE EXCEPTION 'Classificacao manual requer revisao'
          USING ERRCODE = '23514';
      END IF;

      IF v_existente.filial_id IS DISTINCT FROM v_filial
         OR v_existente.nome IS DISTINCT FROM v_nome
         OR COALESCE(v_existente.funcao, '') <> v_funcao
         OR COALESCE(v_existente.secao, '') <> v_secao
         OR COALESCE(v_existente.situacao_rh, '') <> v_situacao THEN

        UPDATE public.colaboradores
        SET filial_id = v_filial,
            nome = v_nome,
            funcao = v_funcao,
            secao = v_secao,
            situacao_rh = v_situacao,
            atualizado_em = now()
        WHERE id = v_existente.id;

        INSERT INTO public.auditoria (
          tabela, registro_id, acao, usuario_id,
          antes, depois
        ) VALUES (
          'colaboradores', v_existente.id::text,
          'importacao_rh0034_atualizacao', v_usuario,
          pg_catalog.jsonb_build_object(
            'filial_id', v_existente.filial_id,
            'importacao_id', v_importacao
          ),
          pg_catalog.jsonb_build_object(
            'filial_id', v_filial,
            'importacao_id', v_importacao
          )
        );

        v_atualizados := v_atualizados + 1;
      ELSE
        v_inalterados := v_inalterados + 1;
      END IF;
    ELSE
      INSERT INTO public.colaboradores (
        empresa_id, filial_id, matricula, nome,
        funcao, secao, situacao_rh,
        participa_programa, categoria_id,
        categorizacao_status
      )
      VALUES (
        v_empresa, v_filial, v_matricula, v_nome,
        v_funcao, v_secao, v_situacao,
        false, NULL, 'pendente'
      )
      RETURNING id INTO v_id;

      INSERT INTO public.auditoria (
        tabela, registro_id, acao, usuario_id, depois
      ) VALUES (
        'colaboradores', v_id::text,
        'importacao_rh0034_inclusao', v_usuario,
        pg_catalog.jsonb_build_object(
          'filial_id', v_filial,
          'importacao_id', v_importacao
        )
      );

      v_inseridos := v_inseridos + 1;
    END IF;
  END LOOP;

  UPDATE public.importacoes
  SET estado = 'confirmada',
      confirmado_em = now(),
      detalhes_validacao = pg_catalog.jsonb_build_object(
        'inseridos', v_inseridos,
        'atualizados', v_atualizados,
        'inalterados', v_inalterados
      )
  WHERE id = v_importacao;

  RETURN pg_catalog.jsonb_build_object(
    'importacaoId', v_importacao,
    'inseridos', v_inseridos,
    'atualizados', v_atualizados,
    'inalterados', v_inalterados,
    'gravacaoExecutada', true
  );

  -- Qualquer erro provoca rollback de toda a chamada SQL.
END;
$$;

REVOKE ALL ON FUNCTION
  public.confirmar_importacao_rh0034(jsonb,text,text)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.confirmar_importacao_rh0034(jsonb,text,text)
TO authenticated;

COMMIT;
