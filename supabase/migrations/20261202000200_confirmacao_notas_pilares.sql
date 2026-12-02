-- Programa Excelencia 5 Estrelas 2027
-- RASCUNHO PARA HOMOLOGACAO. NAO APLICAR NO CLOUD.
-- Sem GRANT de EXECUTE a authenticated nesta etapa.
-- A RPC e deliberadamente inacessivel ate os testes SQL.
BEGIN;

CREATE FUNCTION public.confirmar_importacao_notas_pilares(
  p_tipo text,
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
  v_item jsonb;
  v_pessoa public.colaboradores%ROWTYPE;
  v_filial uuid;
  v_colaborador uuid;
  v_competencia date;
  v_segmento text;
  v_segmento_esperado text;
  v_nota numeric;
  v_fonte text;
  v_historicos integer;
  v_origem text;
  v_categoria_id smallint;
  v_existente uuid;
  v_chave text;
  v_vistos text[] := ARRAY[]::text[];
  v_linha integer;
  v_inseridos integer := 0;
  v_nota_id uuid;
BEGIN
  v_usuario := auth.uid();

  IF v_usuario IS NULL
     OR p_tipo NOT IN (
       'produtividade',
       'dirigibilidade',
       'jornada',
       'treinamentos'
     )
     OR NOT public.pode_importar_tipo(p_tipo)
  THEN
    RAISE EXCEPTION 'Importacao de notas nao autorizada'
      USING ERRCODE = '42501';
  END IF;

  IF p_registros IS NULL
     OR jsonb_typeof(p_registros) <> 'array'
     OR jsonb_array_length(p_registros) NOT BETWEEN 1 AND 10000
     OR p_arquivo_nome IS NULL
     OR length(btrim(p_arquivo_nome)) NOT BETWEEN 1 AND 200
     OR p_arquivo_nome !~* '\.xlsx$'
     OR p_sha256 IS NULL
     OR p_sha256 !~ '^[a-f0-9]{64}$'
  THEN
    RAISE EXCEPTION 'Lote de notas invalido'
      USING ERRCODE = '22023';
  END IF;

  -- Serializa todas as confirmacoes desta RPC.
  -- O indice UNIQUE do banco protege tambem contra
  -- insercoes concorrentes por outros caminhos.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(
      'excelencia2027:notas-pilares:confirmacao'
    )
  );

  IF EXISTS (
    SELECT 1
    FROM public.importacoes
    WHERE tipo = p_tipo
      AND sha256 = p_sha256
      AND estado = 'confirmada'
  ) THEN
    RAISE EXCEPTION 'Arquivo ja confirmado'
      USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.importacoes (
    tipo, arquivo_nome, sha256, estado,
    total_linhas, criado_por
  )
  VALUES (
    p_tipo, btrim(p_arquivo_nome), p_sha256,
    'validando', jsonb_array_length(p_registros),
    v_usuario
  )
  RETURNING id INTO v_importacao;

  FOR v_item IN
    SELECT value FROM jsonb_array_elements(p_registros)
  LOOP
    IF jsonb_typeof(v_item) <> 'object'
       OR jsonb_typeof(v_item->'nota') <> 'number'
       OR jsonb_typeof(v_item->'linha') <> 'number'
    THEN
      RAISE EXCEPTION 'Registro de notas invalido'
        USING ERRCODE = '22023';
    END IF;

    BEGIN
      v_colaborador := (v_item->>'colaboradorId')::uuid;
      v_filial := (v_item->>'filialId')::uuid;
      v_competencia := (v_item->>'competencia')::date;
      v_linha := (v_item->>'linha')::integer;
      v_nota := (v_item->>'nota')::numeric;
    EXCEPTION WHEN invalid_text_representation
        OR datetime_field_overflow
        OR numeric_value_out_of_range THEN
      RAISE EXCEPTION 'Campos de nota invalidos'
        USING ERRCODE = '22023';
    END;

    v_segmento := btrim(v_item->>'segmento');
    v_fonte := v_item->>'fonteDirigibilidade';

    IF v_colaborador IS NULL OR v_filial IS NULL
       OR v_competencia IS NULL
       OR to_char(v_competencia, 'YYYY-MM-DD')
          <> COALESCE(v_item->>'competencia', '')
       OR v_competencia < DATE '2027-01-01'
       OR v_competencia > DATE '2027-12-01'
       OR extract(day from v_competencia) <> 1
       OR v_linha IS NULL OR v_linha < 3
       OR v_nota IS NULL
       OR v_nota < 0 OR v_nota > 100
       OR v_nota <> trunc(v_nota, 2)
       OR v_segmento IS NULL
       OR length(v_segmento) NOT BETWEEN 1 AND 200
    THEN
      RAISE EXCEPTION 'Conteudo de nota invalido'
        USING ERRCODE = '22023';
    END IF;

    IF (
      p_tipo = 'dirigibilidade'
      AND COALESCE(v_fonte, '') NOT IN (
        'gobrax', 'maxtrack', 'idt'
      )
    ) OR (
      p_tipo <> 'dirigibilidade'
      AND v_fonte IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'Fonte de dirigibilidade invalida'
        USING ERRCODE = '22023';
    END IF;

    v_chave := v_colaborador::text || ':' ||
      v_competencia::text || ':' || p_tipo;

    IF v_chave = ANY(v_vistos) THEN
      RAISE EXCEPTION 'Nota repetida no lote'
        USING ERRCODE = '23505';
    END IF;

    v_vistos := pg_catalog.array_append(
      v_vistos, v_chave
    );

    -- SECURITY DEFINER permite verificar tambem notas
    -- ocultas pela RLS, sem expor esses registros ao cliente.
    SELECT * INTO v_pessoa
    FROM public.colaboradores
    WHERE id = v_colaborador
    FOR UPDATE;

    IF NOT FOUND
       OR v_pessoa.filial_id IS DISTINCT FROM v_filial
       OR v_pessoa.participa_programa IS NOT TRUE
       OR NOT public.pode_ler_filial(v_filial)
    THEN
      RAISE EXCEPTION 'Colaborador ou filial nao autorizado'
        USING ERRCODE = '42501';
    END IF;

    -- Deve haver uma unica categoria vigente para a
    -- competencia. Historico ausente/ambiguo bloqueia.
    SELECT count(*), min(h.categoria_id), min(h.origem)
    INTO v_historicos, v_categoria_id, v_origem
    FROM public.historico_categorias h
    WHERE h.colaborador_id = v_colaborador
      AND h.competencia_inicio <= v_competencia
      AND (
        h.competencia_fim IS NULL
        OR h.competencia_fim >= v_competencia
      );

    IF v_historicos <> 1
       OR v_categoria_id IS NULL
       OR v_origem = 'nao_participa'
    THEN
      RAISE EXCEPTION 'Historico de categoria invalido'
        USING ERRCODE = '23514';
    END IF;

    SELECT nome INTO v_segmento_esperado
    FROM public.categorias
    WHERE id = v_categoria_id;

    IF NOT FOUND OR
      pg_catalog.regexp_replace(
        pg_catalog.translate(
          upper(v_segmento),
          'ÁÀÂÃÄÉÊÍÓÔÕÖÚÜÇ',
          'AAAAAEEIOOOOUUC'
        ),
        '[^A-Z0-9]+', ' ', 'g'
      ) IS DISTINCT FROM
      pg_catalog.regexp_replace(
        pg_catalog.translate(
          upper(v_segmento_esperado),
          'ÁÀÂÃÄÉÊÍÓÔÕÖÚÜÇ',
          'AAAAAEEIOOOOUUC'
        ),
        '[^A-Z0-9]+', ' ', 'g'
      )
    THEN
      RAISE EXCEPTION 'Categoria historica divergente'
        USING ERRCODE = '23514';
    END IF;

    SELECT n.id INTO v_existente
    FROM public.notas_mensais n
    WHERE n.colaborador_id = v_colaborador
      AND n.competencia = v_competencia
      AND n.estrela = p_tipo;

    IF FOUND THEN
      RAISE EXCEPTION 'Nota existente: sobrescrita proibida'
        USING ERRCODE = '23505';
    END IF;

    INSERT INTO public.notas_mensais (
      colaborador_id, competencia, estrela, nota,
      fonte_dirigibilidade, origem, importacao_id
    )
    VALUES (
      v_colaborador, v_competencia, p_tipo, v_nota,
      v_fonte, 'planilha', v_importacao
    )
    RETURNING id INTO v_nota_id;

    INSERT INTO public.auditoria (
      tabela, registro_id, acao, usuario_id, depois
    )
    VALUES (
      'notas_mensais', v_nota_id::text,
      'importacao_nota_inclusao', v_usuario,
      pg_catalog.jsonb_build_object(
        'importacao_id', v_importacao,
        'competencia', v_competencia,
        'estrela', p_tipo,
        'filial_id', v_filial
      )
    );

    v_inseridos := v_inseridos + 1;
  END LOOP;

  UPDATE public.importacoes
  SET estado = 'confirmada',
      confirmado_em = now(),
      detalhes_validacao = pg_catalog.jsonb_build_object(
        'inseridos', v_inseridos
      )
  WHERE id = v_importacao;

  RETURN pg_catalog.jsonb_build_object(
    'importacaoId', v_importacao,
    'inseridos', v_inseridos,
    'gravacaoExecutada', true
  );
END;
$$;

-- Bloqueio deliberado nesta fase: nenhum usuario pode
-- invocar a RPC ate a homologacao dos testes SQL.
REVOKE ALL ON FUNCTION
  public.confirmar_importacao_notas_pilares(
    text,jsonb,text,text
  )
FROM PUBLIC, anon, authenticated;

COMMIT;
