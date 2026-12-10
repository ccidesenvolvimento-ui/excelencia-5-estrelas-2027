
-- Estrutura candidata exclusivamente para o piloto.
-- Executar inicialmente dentro de transacao com ROLLBACK.
-- Nao concede acesso de execucao a aplicacao.

DO $$
BEGIN

  IF current_database() <> 'excelencia5_piloto' THEN

    RAISE EXCEPTION 'Banco nao autorizado';

  END IF;

END;
$$;

CREATE SCHEMA excelencia_seguranca_privado_piloto;

REVOKE ALL
ON SCHEMA excelencia_seguranca_privado_piloto
FROM PUBLIC, anon, authenticated;

CREATE TABLE
excelencia_seguranca_privado_piloto.fontes_fechadas (

  id uuid PRIMARY KEY
    DEFAULT gen_random_uuid(),

  empresa_id uuid NOT NULL
    REFERENCES public.empresas(id),

  filial_id uuid NOT NULL
    REFERENCES public.filiais(id),

  competencia date NOT NULL,

  tipo text NOT NULL,

  importacao_id uuid NOT NULL UNIQUE
    REFERENCES public.importacoes(id),

  sha256 text NOT NULL,

  quantidade integer NOT NULL,

  participantes jsonb NOT NULL,

  fechado_por uuid NOT NULL
    REFERENCES auth.users(id),

  fechado_em timestamptz NOT NULL
    DEFAULT now(),

  CONSTRAINT seguranca_fonte_unica
    UNIQUE (
      empresa_id,
      filial_id,
      competencia,
      tipo
    ),

  CONSTRAINT seguranca_tipo_fonte
    CHECK (
      tipo IN (
        'acidentes',
        'advertencias'
      )
    ),

  CONSTRAINT seguranca_competencia_2027
    CHECK (
      competencia >= DATE '2027-01-01'
      AND competencia <= DATE '2027-12-01'
      AND EXTRACT(DAY FROM competencia) = 1
    ),

  CONSTRAINT seguranca_hash_valido
    CHECK (
      sha256 ~ '^[a-f0-9]{64}$'
    ),

  CONSTRAINT seguranca_quantidade_valida
    CHECK (
      quantidade BETWEEN 0 AND 10000
    ),

  CONSTRAINT seguranca_participantes_validos
    CHECK (
      jsonb_typeof(participantes) = 'array'
      AND jsonb_array_length(participantes)
        BETWEEN 1 AND 10000
    )

);

ALTER TABLE
excelencia_seguranca_privado_piloto.fontes_fechadas
ENABLE ROW LEVEL SECURITY;

REVOKE ALL
ON TABLE
excelencia_seguranca_privado_piloto.fontes_fechadas
FROM PUBLIC, anon, authenticated;

CREATE TABLE
excelencia_seguranca_privado_piloto.competencias_fechadas (

  id uuid PRIMARY KEY
    DEFAULT gen_random_uuid(),

  empresa_id uuid NOT NULL
    REFERENCES public.empresas(id),

  filial_id uuid NOT NULL
    REFERENCES public.filiais(id),

  competencia date NOT NULL,

  acidentes_id uuid NOT NULL UNIQUE
    REFERENCES
    excelencia_seguranca_privado_piloto.fontes_fechadas(id),

  advertencias_id uuid NOT NULL UNIQUE
    REFERENCES
    excelencia_seguranca_privado_piloto.fontes_fechadas(id),

  total_participantes integer NOT NULL,

  total_penalizados integer NOT NULL,

  fechado_por uuid NOT NULL
    REFERENCES auth.users(id),

  fechado_em timestamptz NOT NULL
    DEFAULT now(),

  CONSTRAINT seguranca_competencia_unica
    UNIQUE (
      empresa_id,
      filial_id,
      competencia
    ),

  CHECK (
    acidentes_id <> advertencias_id
  ),

  CHECK (
    total_participantes BETWEEN 1 AND 10000
  ),

  CHECK (
    total_penalizados BETWEEN 0
      AND total_participantes
  ),

  CHECK (
    competencia >= DATE '2027-01-01'
    AND competencia <= DATE '2027-12-01'
    AND EXTRACT(DAY FROM competencia) = 1
  )

);

ALTER TABLE
excelencia_seguranca_privado_piloto.competencias_fechadas
ENABLE ROW LEVEL SECURITY;

REVOKE ALL
ON TABLE
excelencia_seguranca_privado_piloto.competencias_fechadas
FROM PUBLIC, anon, authenticated;

CREATE FUNCTION
excelencia_seguranca_privado_piloto.confirmar_fonte_interna(

  p_empresa uuid,

  p_filial uuid,

  p_competencia date,

  p_tipo text,

  p_arquivo text,

  p_sha256 text,

  p_registros jsonb,

  p_participantes jsonb,

  p_declaracao_fechamento boolean

)
RETURNS jsonb

LANGUAGE plpgsql

SECURITY DEFINER

SET search_path = ''

AS $function$

DECLARE

  v_usuario uuid := auth.uid();

  v_importacao uuid;
  v_fonte uuid;
  v_fechamento uuid;

  v_acidentes uuid;
  v_advertencias uuid;

  v_participantes jsonb;

  v_total integer;
  v_penalizados integer;
  v_inseridos integer;

  v_tipo_penalizacao text;

BEGIN

  IF v_usuario IS NULL THEN

    RAISE EXCEPTION 'Identidade obrigatoria'
      USING ERRCODE = '42501';

  END IF;

  IF p_tipo IS NULL
    OR p_tipo NOT IN (
      'acidentes',
      'advertencias'
    )
    OR public.pode_importar_tipo(p_tipo)
       IS DISTINCT FROM TRUE
    OR public.pode_ler_filial(p_filial)
       IS DISTINCT FROM TRUE
  THEN

    RAISE EXCEPTION 'Operacao nao autorizada'
      USING ERRCODE = '42501';

  END IF;

  IF NOT EXISTS (

    SELECT 1
    FROM public.permissoes_usuario pu
    WHERE pu.usuario_id = v_usuario
      AND pu.permissao = 'Importações:Visualizar'

  ) THEN

    RAISE EXCEPTION 'Acesso a importacoes obrigatorio'
      USING ERRCODE = '42501';

  END IF;

  IF p_declaracao_fechamento
      IS DISTINCT FROM TRUE
    OR p_empresa IS NULL
    OR p_filial IS NULL
    OR p_competencia IS NULL
    OR p_competencia < DATE '2027-01-01'
    OR p_competencia > DATE '2027-12-01'
    OR EXTRACT(DAY FROM p_competencia) <> 1
    OR p_arquivo IS NULL
    OR length(p_arquivo) NOT BETWEEN 6 AND 200
    OR p_arquivo !~* '\.xlsx$'
    OR p_arquivo ~ '[/\\[:cntrl:]]'
    OR p_sha256 IS NULL
    OR p_sha256 !~ '^[a-f0-9]{64}$'
    OR jsonb_typeof(p_registros)
       IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_participantes)
       IS DISTINCT FROM 'array'
  THEN

    RAISE EXCEPTION 'Contrato de fechamento invalido';

  END IF;

  IF jsonb_array_length(p_registros) > 10000
    OR jsonb_array_length(p_participantes)
       NOT BETWEEN 1 AND 10000
  THEN

    RAISE EXCEPTION 'Limite de registros excedido';

  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(

    pg_catalog.hashtextextended(

      'excelencia2027:seguranca:fechamento',

      0

    )

  );

  -- Impede mudancas concorrentes no cadastro,
  -- historico e permissoes durante o fechamento.
  -- Estrategia conservadora para o piloto.

  LOCK TABLE

    public.colaboradores,

    public.historico_categorias,

    public.filiais,

    public.perfis,

    public.permissoes_usuario,

    public.filiais_usuario

  IN SHARE MODE;

  IF public.pode_importar_tipo(p_tipo)
       IS DISTINCT FROM TRUE
    OR public.pode_ler_filial(p_filial)
       IS DISTINCT FROM TRUE
    OR NOT EXISTS (

      SELECT 1
      FROM public.permissoes_usuario pu
      WHERE pu.usuario_id = v_usuario
        AND pu.permissao = 'Importações:Visualizar'

    )
  THEN

    RAISE EXCEPTION 'Autorizacao alterada'
      USING ERRCODE = '42501';

  END IF;

  IF NOT EXISTS (

    SELECT 1
    FROM public.filiais f
    WHERE f.id = p_filial
      AND f.empresa_id = p_empresa
      AND f.ativa IS TRUE

  ) THEN

    RAISE EXCEPTION 'Empresa ou filial invalida';

  END IF;

  IF EXISTS (

    SELECT 1

    FROM
      excelencia_seguranca_privado_piloto.fontes_fechadas f

    WHERE f.empresa_id = p_empresa
      AND f.filial_id = p_filial
      AND f.competencia = p_competencia
      AND f.tipo = p_tipo

  ) THEN

    RAISE EXCEPTION 'Fonte ja encerrada'
      USING ERRCODE = '23505';

  END IF;

  -- O piloto nao admite fechamento de cadastros
  -- com historico ambiguo ou desligamento.
  -- A politica temporal sera homologada separadamente.

  IF EXISTS (

    SELECT 1

    FROM public.colaboradores c

    WHERE c.empresa_id = p_empresa
      AND c.filial_id = p_filial
      AND c.participa_programa IS TRUE

      AND (

        c.desligado_manual IS TRUE

        OR c.desligado_em IS NOT NULL

        OR (

          SELECT count(*)

          FROM public.historico_categorias h

          WHERE h.colaborador_id = c.id

            AND h.competencia_inicio
                <= p_competencia

            AND (

              h.competencia_fim IS NULL

              OR h.competencia_fim
                 >= p_competencia

            )

        ) <> 1

      )

  ) THEN

    RAISE EXCEPTION
      'Cadastro temporal requer revisao';

  END IF;

  SELECT COALESCE(

    jsonb_agg(

      jsonb_build_object(

        'colaboradorId', c.id,

        'matricula', c.matricula,

        'categoriaId', h.categoria_id

      )

      ORDER BY c.id::text

    ),

    '[]'::jsonb

  )

  INTO v_participantes

  FROM public.colaboradores c

  JOIN public.historico_categorias h

    ON h.colaborador_id = c.id

    AND h.competencia_inicio
        <= p_competencia

    AND (

      h.competencia_fim IS NULL

      OR h.competencia_fim
         >= p_competencia

    )

  WHERE c.empresa_id = p_empresa

    AND c.filial_id = p_filial

    AND c.participa_programa IS TRUE;

  IF v_participantes <> p_participantes THEN

    RAISE EXCEPTION
      'Populacao participante divergente';

  END IF;

  v_total := jsonb_array_length(
    v_participantes
  );

  IF v_total = 0 THEN

    RAISE EXCEPTION
      'Nenhum participante autorizado';

  END IF;

  -- As duas fontes precisam referir-se
  -- a mesma populacao cadastral.

  IF EXISTS (

    SELECT 1

    FROM
      excelencia_seguranca_privado_piloto.fontes_fechadas f

    WHERE f.empresa_id = p_empresa

      AND f.filial_id = p_filial

      AND f.competencia = p_competencia

      AND f.participantes
          <> v_participantes

  ) THEN

    RAISE EXCEPTION
      'Cadastro alterado entre fechamentos';

  END IF;

  v_tipo_penalizacao := CASE

    WHEN p_tipo = 'acidentes'
      THEN 'acidente'

    ELSE 'advertencia'

  END;

  IF EXISTS (

    SELECT 1

    FROM jsonb_array_elements(
      p_registros
    ) AS r(valor)

    WHERE

      jsonb_typeof(r.valor)
        IS DISTINCT FROM 'object'

      OR r.valor->>'empresaId'
        IS DISTINCT FROM p_empresa::text

      OR r.valor->>'filialId'
        IS DISTINCT FROM p_filial::text

      OR r.valor->>'competencia'
        IS DISTINCT FROM p_competencia::text

      OR r.valor->>'tipo'
        IS DISTINCT FROM v_tipo_penalizacao

      OR jsonb_typeof(r.valor->'descricao')
        IS DISTINCT FROM 'string'

      OR length(
        btrim(r.valor->>'descricao')
      ) NOT BETWEEN 1 AND 2000

      OR NOT EXISTS (

        SELECT 1

        FROM jsonb_array_elements(
          v_participantes
        ) AS p(valor)

        WHERE p.valor->>'colaboradorId'
          = r.valor->>'colaboradorId'

      )

  ) THEN

    RAISE EXCEPTION
      'Ocorrencia invalida ou fora do escopo';

  END IF;

  IF EXISTS (

    SELECT 1

    FROM jsonb_array_elements(
      p_registros
    ) AS r(valor)

    GROUP BY

      r.valor->>'colaboradorId',

      lower(
        btrim(r.valor->>'descricao')
      )

    HAVING count(*) > 1

  ) THEN

    RAISE EXCEPTION
      'Ocorrencia duplicada';

  END IF;

  IF EXISTS (

    SELECT 1

    FROM public.notas_mensais n

    JOIN public.colaboradores c
      ON c.id = n.colaborador_id

    WHERE c.empresa_id = p_empresa

      AND c.filial_id = p_filial

      AND n.competencia = p_competencia

      AND n.estrela = 'seguranca'

  ) THEN

    RAISE EXCEPTION
      'Notas de Seguranca ja existentes';

  END IF;

  INSERT INTO public.importacoes (

    tipo,

    competencia,

    arquivo_nome,

    sha256,

    estado,

    total_linhas,

    detalhes_validacao,

    criado_por,

    confirmado_em

  )

  VALUES (

    p_tipo,

    p_competencia,

    p_arquivo,

    p_sha256,

    'confirmada',

    jsonb_array_length(p_registros),

    jsonb_build_object(

      'empresaId', p_empresa,

      'filialId', p_filial,

      'fechamentoDeclarado', true,

      'participantes', v_total

    ),

    v_usuario,

    now()

  )

  RETURNING id
    INTO v_importacao;

  INSERT INTO public.penalizacoes_seguranca (

    colaborador_id,

    competencia,

    tipo,

    descricao,

    importacao_id

  )

  SELECT

    (r.valor->>'colaboradorId')::uuid,

    p_competencia,

    v_tipo_penalizacao,

    btrim(r.valor->>'descricao'),

    v_importacao

  FROM jsonb_array_elements(
    p_registros
  ) AS r(valor);

  INSERT INTO
    excelencia_seguranca_privado_piloto.fontes_fechadas (

      empresa_id,

      filial_id,

      competencia,

      tipo,

      importacao_id,

      sha256,

      quantidade,

      participantes,

      fechado_por

    )

  VALUES (

    p_empresa,

    p_filial,

    p_competencia,

    p_tipo,

    v_importacao,

    p_sha256,

    jsonb_array_length(p_registros),

    v_participantes,

    v_usuario

  )

  RETURNING id INTO v_fonte;

  INSERT INTO public.auditoria (

    tabela,

    registro_id,

    acao,

    usuario_id,

    depois

  )

  VALUES (

    'fontes_seguranca',

    v_fonte::text,

    'fechar_fonte',

    v_usuario,

    jsonb_build_object(

      'tipo', p_tipo,

      'importacaoId', v_importacao,

      'empresaId', p_empresa,

      'filialId', p_filial,

      'competencia', p_competencia,

      'quantidade',

      jsonb_array_length(p_registros)

    )

  );

  SELECT f.id

  INTO v_acidentes

  FROM
    excelencia_seguranca_privado_piloto.fontes_fechadas f

  WHERE f.empresa_id = p_empresa

    AND f.filial_id = p_filial

    AND f.competencia = p_competencia

    AND f.tipo = 'acidentes';

  SELECT f.id

  INTO v_advertencias

  FROM
    excelencia_seguranca_privado_piloto.fontes_fechadas f

  WHERE f.empresa_id = p_empresa

    AND f.filial_id = p_filial

    AND f.competencia = p_competencia

    AND f.tipo = 'advertencias';

  IF v_acidentes IS NULL
    OR v_advertencias IS NULL
  THEN

    RETURN jsonb_build_object(

      'fonteId', v_fonte,

      'importacaoId', v_importacao,

      'fonteFechada', true,

      'competenciaFechada', false,

      'notasInseridas', 0

    );

  END IF;

  -- Ambas as fontes estao encerradas.
  -- Derivar as notas exclusivamente das ocorrencias
  -- relacionadas aos dois comprovantes persistidos.

  WITH fontes AS (

    SELECT importacao_id

    FROM
      excelencia_seguranca_privado_piloto.fontes_fechadas

    WHERE id IN (
      v_acidentes,
      v_advertencias
    )

  ),

  penalizados AS (

    SELECT DISTINCT p.colaborador_id

    FROM public.penalizacoes_seguranca p

    JOIN fontes f
      ON f.importacao_id = p.importacao_id

    WHERE p.competencia = p_competencia

  )

  INSERT INTO public.notas_mensais (

    colaborador_id,

    competencia,

    estrela,

    nota,

    fonte_dirigibilidade,

    origem,

    importacao_id

  )

  SELECT

    (p.valor->>'colaboradorId')::uuid,

    p_competencia,

    'seguranca',

    CASE

      WHEN EXISTS (

        SELECT 1

        FROM penalizados x

        WHERE x.colaborador_id =

          (p.valor->>'colaboradorId')::uuid

      )

      THEN 0

      ELSE 100

    END,

    NULL,

    'seguranca_calculada',

    v_importacao

  FROM jsonb_array_elements(
    v_participantes
  ) AS p(valor);

  GET DIAGNOSTICS
    v_inseridos = ROW_COUNT;

  IF v_inseridos <> v_total THEN

    RAISE EXCEPTION
      'Quantidade de notas inconsistente';

  END IF;

  SELECT count(*)

  INTO v_penalizados

  FROM public.notas_mensais n

  WHERE n.importacao_id = v_importacao

    AND n.estrela = 'seguranca'

    AND n.nota = 0;

  INSERT INTO
    excelencia_seguranca_privado_piloto.competencias_fechadas (

      empresa_id,

      filial_id,

      competencia,

      acidentes_id,

      advertencias_id,

      total_participantes,

      total_penalizados,

      fechado_por

    )

  VALUES (

    p_empresa,

    p_filial,

    p_competencia,

    v_acidentes,

    v_advertencias,

    v_total,

    v_penalizados,

    v_usuario

  )

  RETURNING id INTO v_fechamento;

  INSERT INTO public.auditoria (

    tabela,

    registro_id,

    acao,

    usuario_id,

    depois

  )

  VALUES (

    'competencias_seguranca',

    v_fechamento::text,

    'calcular_seguranca',

    v_usuario,

    jsonb_build_object(

      'empresaId', p_empresa,

      'filialId', p_filial,

      'competencia', p_competencia,

      'acidentesId', v_acidentes,

      'advertenciasId', v_advertencias,

      'notasInseridas', v_inseridos,

      'penalizados', v_penalizados

    )

  );

  RETURN jsonb_build_object(

    'fonteId', v_fonte,

    'importacaoId', v_importacao,

    'fechamentoId', v_fechamento,

    'fonteFechada', true,

    'competenciaFechada', true,

    'notasInseridas', v_inseridos,

    'totalPenalizados', v_penalizados

  );

END;

$function$;

REVOKE ALL ON FUNCTION

excelencia_seguranca_privado_piloto.confirmar_fonte_interna(

  uuid,
  uuid,
  date,
  text,
  text,
  text,
  jsonb,
  jsonb,
  boolean

)

FROM PUBLIC, anon, authenticated;

-- Nenhum GRANT de execucao nesta etapa.
