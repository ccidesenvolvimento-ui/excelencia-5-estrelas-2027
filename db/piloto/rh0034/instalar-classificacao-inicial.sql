
-- Programa Excelencia 5 Estrelas 2027
-- Classificacao inicial de colaboradores
-- Instalador exclusivo do banco piloto
-- Nao executar em ambiente corporativo.
-- Nao concede permissoes administrativas a usuarios.
-- Nao inclui colaboradores ficticios de teste.

BEGIN;

SET LOCAL lock_timeout = '5s';

SET LOCAL statement_timeout = '30s';

DO $$
BEGIN

  IF current_database() <> 'excelencia5_piloto' THEN

    RAISE EXCEPTION 'Instalacao restrita ao banco piloto';

  END IF;

  IF current_user <> 'postgres' THEN

    RAISE EXCEPTION 'Executor de instalacao invalido';

  END IF;

  IF to_regrole(
    'excelencia_rh0034_confirmador_piloto'
  ) IS NULL THEN

    RAISE EXCEPTION 'Role confirmadora ausente';

  END IF;

  IF to_regrole(
    'excelencia_classificacao_executor_piloto'
  ) IS NOT NULL THEN

    RAISE EXCEPTION 'Executor de classificacao ja existe';

  END IF;

  IF to_regclass(
    'excelencia_rh0034_privado_piloto.classificacoes_encerradas'
  ) IS NOT NULL THEN

    RAISE EXCEPTION 'Estrutura de encerramento ja existe';

  END IF;

END;
$$;

-- Componente: executor-classificacao-identificada.sql.txt

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '20s';

DO $$
BEGIN

  IF current_database() <> 'excelencia5_piloto' THEN
    RAISE EXCEPTION 'Banco incorreto';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname =
      'excelencia_classificacao_executor_piloto'
  ) THEN
    RAISE EXCEPTION 'Executor ja existente';
  END IF;

  -- Permissoes previamente provisionadas sao permitidas
  -- somente para administradores ativos com acesso autorizado.

  LOCK TABLE
    public.perfis,
    public.permissoes_usuario,
    public.filiais_usuario,
    public.filiais
  IN SHARE MODE;

  IF EXISTS (
    SELECT 1
    FROM public.permissoes_usuario pu
    WHERE pu.permissao = 'RH0034:Editar'
      AND (
        NOT EXISTS (
          SELECT 1
          FROM public.perfis p
          WHERE p.usuario_id = pu.usuario_id
            AND p.ativo IS TRUE
            AND p.administrador IS TRUE
        )
        OR NOT EXISTS (
          SELECT 1
          FROM public.permissoes_usuario pv
          WHERE pv.usuario_id = pu.usuario_id
            AND pv.permissao = 'RH0034:Visualizar'
        )
        OR NOT EXISTS (
          SELECT 1
          FROM public.filiais_usuario fu
          JOIN public.filiais f ON f.id = fu.filial_id
          WHERE fu.usuario_id = pu.usuario_id
            AND f.ativa IS TRUE
        )
      )
  ) THEN
    RAISE EXCEPTION 'Permissao de edicao sem autorizacao valida';
  END IF;

END;
$$;

CREATE ROLE excelencia_classificacao_executor_piloto
  NOLOGIN NOINHERIT NOSUPERUSER
  NOCREATEROLE NOCREATEDB
  NOREPLICATION NOBYPASSRLS;

GRANT USAGE ON SCHEMA
  public,
  auth,
  excelencia_rh0034_privado_piloto
TO excelencia_classificacao_executor_piloto;

GRANT EXECUTE ON FUNCTION
  auth.uid(),
  public.eh_administrador_ativo(),
  public.pode_ler_filial(uuid),
  public.pode_ler_colaborador(uuid)
TO excelencia_classificacao_executor_piloto;

GRANT SELECT ON
  public.perfis,
  public.permissoes_usuario,
  public.filiais_usuario,
  public.empresas,
  public.filiais,
  public.categorias,
  public.colaboradores,
  public.historico_categorias,
  public.importacoes,
  public.notas_mensais,
  public.regras_classificacao
TO excelencia_classificacao_executor_piloto;

GRANT UPDATE (
  categoria_id,
  participa_programa,
  categorizacao_status,
  atualizado_em
)
ON public.colaboradores
TO excelencia_classificacao_executor_piloto;

GRANT INSERT (
  colaborador_id,
  categoria_id,
  origem,
  competencia_inicio,
  competencia_fim,
  motivo,
  aprovado_por
)
ON public.historico_categorias
TO excelencia_classificacao_executor_piloto;

GRANT INSERT (
  tabela,
  registro_id,
  acao,
  usuario_id,
  antes,
  depois
)
ON public.auditoria
TO excelencia_classificacao_executor_piloto;

GRANT USAGE ON SEQUENCE
  public.auditoria_id_seq
TO excelencia_classificacao_executor_piloto;

DO $$
DECLARE
  v_tabela text;
BEGIN

  FOREACH v_tabela IN ARRAY ARRAY[
    'perfis',
    'permissoes_usuario',
    'filiais_usuario',
    'empresas',
    'filiais',
    'categorias',
    'colaboradores',
    'historico_categorias',
    'importacoes',
    'notas_mensais',
    'regras_classificacao'
  ]
  LOOP

    EXECUTE format(
      'CREATE POLICY classificacao_executor_leitura
       ON public.%I
       FOR SELECT
       TO excelencia_classificacao_executor_piloto
       USING (public.eh_administrador_ativo())',
      v_tabela
    );

  END LOOP;

END;
$$;

CREATE POLICY classificacao_executor_atualizacao
ON public.colaboradores
FOR UPDATE
TO excelencia_classificacao_executor_piloto

USING (
  public.eh_administrador_ativo()
  AND public.pode_ler_filial(filial_id)
  AND categorizacao_status = 'pendente'
  AND categoria_id IS NULL
  AND participa_programa IS FALSE
)

WITH CHECK (
  public.eh_administrador_ativo()
  AND public.pode_ler_filial(filial_id)
  AND (
    (
      categorizacao_status IN (
        'automatica', 'manual'
      )
      AND categoria_id BETWEEN 1 AND 8
      AND participa_programa IS TRUE
    )
    OR
    (
      categorizacao_status = 'nao_participa'
      AND categoria_id IS NULL
      AND participa_programa IS FALSE
    )
  )
);

CREATE POLICY classificacao_executor_historico
ON public.historico_categorias
FOR INSERT
TO excelencia_classificacao_executor_piloto

WITH CHECK (
  public.eh_administrador_ativo()
  AND public.pode_ler_colaborador(colaborador_id)
  AND aprovado_por = auth.uid()
  AND competencia_inicio = DATE '2027-01-01'
  AND competencia_fim IS NULL
  AND regra_id IS NULL
  AND (
    (
      origem IN ('automatica', 'manual')
      AND categoria_id BETWEEN 1 AND 8
    )
    OR
    (
      origem = 'nao_participa'
      AND categoria_id IS NULL
    )
  )
);

CREATE POLICY classificacao_executor_auditoria
ON public.auditoria
FOR INSERT
TO excelencia_classificacao_executor_piloto

WITH CHECK (
  public.eh_administrador_ativo()
  AND usuario_id = auth.uid()
  AND tabela = 'colaboradores'
  AND acao = 'classificacao_inicial'
);

GRANT INSERT (id)
ON public.historico_categorias
TO excelencia_classificacao_executor_piloto;


-- Componente: bloqueio-classificacao-piloto.sql.txt

CREATE FUNCTION
  excelencia_rh0034_privado_piloto.bloquear_classificacao_inicial()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $funcao$
DECLARE
  v_usuario uuid := auth.uid();
BEGIN

  IF current_database() <> 'excelencia5_piloto'
     OR v_usuario IS NULL
     OR NOT public.eh_administrador_ativo()
     OR NOT EXISTS (
       SELECT 1
       FROM public.permissoes_usuario
       WHERE usuario_id = v_usuario
         AND permissao = 'RH0034:Editar'
     )
     OR NOT EXISTS (
       SELECT 1
       FROM public.permissoes_usuario
       WHERE usuario_id = v_usuario
         AND permissao = 'RH0034:Visualizar'
     )
  THEN
    RAISE EXCEPTION 'Bloqueio nao autorizado'
      USING ERRCODE = '42501';
  END IF;

  IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtext(
      'excelencia2027:rh0034:confirmacao'
    )) THEN
    RAISE EXCEPTION 'Classificacao concorrente'
      USING ERRCODE = '55P03';
  END IF;

  IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtext(
      'excelencia2027:notas-pilares:confirmacao'
    )) THEN
    RAISE EXCEPTION 'Classificacao concorrente'
      USING ERRCODE = '55P03';
  END IF;

  LOCK TABLE
    public.perfis,
    public.permissoes_usuario,
    public.filiais_usuario,
    public.empresas,
    public.filiais,
    public.categorias,
    public.colaboradores,
    public.historico_categorias,
    public.importacoes,
    public.notas_mensais,
    public.regras_classificacao,
    public.auditoria
  IN SHARE ROW EXCLUSIVE MODE NOWAIT;

  IF auth.uid() IS DISTINCT FROM v_usuario
     OR NOT public.eh_administrador_ativo()
     OR NOT EXISTS (
       SELECT 1
       FROM public.permissoes_usuario
       WHERE usuario_id = v_usuario
         AND permissao = 'RH0034:Editar'
     )
     OR NOT EXISTS (
       SELECT 1
       FROM public.permissoes_usuario
       WHERE usuario_id = v_usuario
         AND permissao = 'RH0034:Visualizar'
     )
  THEN
    RAISE EXCEPTION 'Autorizacao revogada'
      USING ERRCODE = '42501';
  END IF;

  RETURN true;

END;
$funcao$;

REVOKE ALL ON FUNCTION
  excelencia_rh0034_privado_piloto.bloquear_classificacao_inicial()
FROM PUBLIC, anon, authenticated,
     excelencia_rh0034_confirmador_piloto,
     excelencia_rh0034_login_piloto;

GRANT EXECUTE ON FUNCTION
  excelencia_rh0034_privado_piloto.bloquear_classificacao_inicial()
TO excelencia_classificacao_executor_piloto;


-- Componente: confirmacao-classificacao-identificada.sql.txt

CREATE FUNCTION
  excelencia_rh0034_privado_piloto.classificar_inicial_restrita(
    p_colaborador_id uuid,
    p_tipo text,
    p_categoria_id smallint,
    p_motivo text,
    p_operacao_id uuid
  )
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $funcao$
DECLARE

  v_usuario uuid := auth.uid();
  v_colaborador public.colaboradores%ROWTYPE;
  v_funcao text;
  v_categoria_prioritaria smallint;
  v_exclusao_obrigatoria boolean;
  v_historico uuid;
  v_antes jsonb;
  v_depois jsonb;
  v_motivo text;
  v_quantidade integer;

BEGIN

  IF current_database() <> 'excelencia5_piloto' THEN
    RAISE EXCEPTION 'Banco nao autorizado';
  END IF;

  IF v_usuario IS NULL
     OR NOT public.eh_administrador_ativo()
     OR NOT EXISTS (
       SELECT 1
       FROM public.permissoes_usuario
       WHERE usuario_id = v_usuario
         AND permissao = 'RH0034:Editar'
      )
      OR NOT EXISTS (
        SELECT 1
        FROM public.permissoes_usuario
        WHERE usuario_id = v_usuario
          AND permissao = 'RH0034:Visualizar'
      ) THEN

    RAISE EXCEPTION 'Classificacao nao autorizada'
      USING ERRCODE = '42501';

  END IF;

  IF p_operacao_id IS NULL
     OR p_colaborador_id IS NULL
     OR p_tipo IS NULL
     OR p_tipo NOT IN (
       'automatica',
       'manual',
       'nao_participa'
     ) THEN

    RAISE EXCEPTION 'Parametros invalidos'
      USING ERRCODE = '22023';

  END IF;

  v_motivo := btrim(p_motivo);

  IF v_motivo IS NULL
     OR char_length(v_motivo) NOT BETWEEN 10 AND 500
  THEN

    RAISE EXCEPTION 'Justificativa invalida'
      USING ERRCODE = '22023';

  END IF;

  IF excelencia_rh0034_privado_piloto
       .bloquear_classificacao_inicial()
       IS DISTINCT FROM true
  THEN
    RAISE EXCEPTION 'Bloqueio nao confirmado';
  END IF;

  IF auth.uid() IS DISTINCT FROM v_usuario
     OR NOT public.eh_administrador_ativo()
     OR NOT EXISTS (
       SELECT 1
       FROM public.permissoes_usuario
       WHERE usuario_id = v_usuario
         AND permissao = 'RH0034:Editar'
      )
      OR NOT EXISTS (
        SELECT 1
        FROM public.permissoes_usuario
        WHERE usuario_id = v_usuario
          AND permissao = 'RH0034:Visualizar'
      ) THEN

    RAISE EXCEPTION 'Autorizacao revogada'
      USING ERRCODE = '42501';

  END IF;

  SELECT *
  INTO v_colaborador
  FROM public.colaboradores
  WHERE id = p_colaborador_id
  FOR UPDATE;

  IF NOT FOUND
     OR NOT public.pode_ler_filial(
       v_colaborador.filial_id
     ) THEN

    RAISE EXCEPTION 'Colaborador nao autorizado'
      USING ERRCODE = '42501';

  END IF;

  IF v_colaborador.categorizacao_status
       <> 'pendente'
     OR v_colaborador.categoria_id IS NOT NULL
     OR v_colaborador.participa_programa
     OR v_colaborador.desligado_manual
     OR v_colaborador.desligado_em IS NOT NULL
     OR EXISTS (
       SELECT 1
       FROM public.historico_categorias
       WHERE colaborador_id = p_colaborador_id
     )
     OR EXISTS (
       SELECT 1
       FROM public.notas_mensais
       WHERE colaborador_id = p_colaborador_id
     ) THEN

    RAISE EXCEPTION
      'Somente classificacao inicial permitida'
      USING ERRCODE = '22023';

  END IF;

  /*
   * A primeira entrega candidata nao utiliza
   * regras dinamicas por operacao.
   * Bloqueia se esse contrato mudar.
   */

  IF EXISTS (
    SELECT 1
    FROM public.regras_classificacao
    WHERE ativa IS TRUE
  ) THEN

    RAISE EXCEPTION
      'Regras dinamicas exigem nova validacao'
      USING ERRCODE = '22023';

  END IF;

  v_funcao := btrim(
    regexp_replace(
      upper(
        regexp_replace(
          normalize(
            coalesce(v_colaborador.funcao, ''),
            NFD
          ),
          U&'[\0300-\036F]',
          '',
          'g'
        ) COLLATE pg_catalog."C"
      ),
      '[^A-Z0-9]+',
      ' ',
      'g'
    )
  );

  v_exclusao_obrigatoria :=
    (
      v_funcao ~ '\mOPERADOR\M'
      AND v_funcao ~ '\mEMPILHADEIRA\M'
    )
    OR v_funcao ~ '\mMANOBRISTA\M'
    OR (
      v_funcao ~ '\mMOTORISTA\M'
      AND v_funcao ~ '\mINSTRUTOR\M'
    );

  IF NOT v_exclusao_obrigatoria THEN

    IF v_funcao ~ '\mMOTORISTA\M'
       AND v_funcao ~ '\m(TRUCK|TOCO|BITRUCK)\M'
    THEN

      v_categoria_prioritaria := 6;

    ELSIF v_funcao ~ '\mTRATORISTA\M'
       OR (
         v_funcao ~ '\mOPERADOR\M'
         AND v_funcao ~
           '\m(MAQUINA|MAQUINAS|TRATOR|TRATORES)\M'
       )
    THEN

      v_categoria_prioritaria := 8;

    END IF;

  END IF;

  IF p_tipo = 'nao_participa' THEN

    IF v_categoria_prioritaria IS NOT NULL THEN
      RAISE EXCEPTION
        'Exclusao contradiz regra prioritaria homologada'
        USING ERRCODE = '22023';
    END IF;

    IF p_categoria_id IS NOT NULL THEN
      RAISE EXCEPTION 'Nao participante com categoria'
        USING ERRCODE = '22023';
    END IF;

  ELSE

    IF p_categoria_id IS NULL
       OR p_categoria_id NOT BETWEEN 1 AND 8
       OR NOT EXISTS (
         SELECT 1
         FROM public.categorias
         WHERE id = p_categoria_id
       ) THEN

      RAISE EXCEPTION 'Categoria invalida'
        USING ERRCODE = '22023';

    END IF;

    IF v_exclusao_obrigatoria THEN

      RAISE EXCEPTION 'Exclusao obrigatoria'
        USING ERRCODE = '22023';

    END IF;

    IF v_categoria_prioritaria IS NOT NULL
       AND p_categoria_id <> v_categoria_prioritaria
    THEN

      RAISE EXCEPTION
        'Categoria contradiz regra prioritaria'
        USING ERRCODE = '22023';

    END IF;

    IF p_tipo = 'automatica'
       AND p_categoria_id IS DISTINCT FROM
         v_categoria_prioritaria
    THEN

      RAISE EXCEPTION 'Regra automatica nao comprovada'
        USING ERRCODE = '22023';

    END IF;

  END IF;

  v_antes := jsonb_build_object(
    'categoria_id', v_colaborador.categoria_id,
    'participa_programa',
      v_colaborador.participa_programa,
    'categorizacao_status',
      v_colaborador.categorizacao_status
  );

  UPDATE public.colaboradores
  SET
    categoria_id = p_categoria_id,
    participa_programa =
      p_tipo <> 'nao_participa',
    categorizacao_status = p_tipo,
    atualizado_em = now()
  WHERE id = p_colaborador_id
    AND categorizacao_status = 'pendente'
    AND categoria_id IS NULL
    AND participa_programa IS FALSE;

  GET DIAGNOSTICS v_quantidade = ROW_COUNT;

  IF v_quantidade <> 1 THEN
    RAISE EXCEPTION 'Atualizacao inconsistente';
  END IF;

  INSERT INTO public.historico_categorias (
    id,
    colaborador_id,
    categoria_id,
    origem,
    competencia_inicio,
    competencia_fim,
    motivo,
    aprovado_por
  )
  VALUES (
    p_operacao_id,
    p_colaborador_id,
    p_categoria_id,
    p_tipo,
    DATE '2027-01-01',
    NULL,
    v_motivo,
    v_usuario
  )
  RETURNING id INTO v_historico;

  v_depois := jsonb_build_object(
    'categoria_id', p_categoria_id,
    'participa_programa',
      p_tipo <> 'nao_participa',
    'categorizacao_status', p_tipo,
    'historico_id', v_historico,
    'competencia_inicio', '2027-01-01',
    'motivo', v_motivo
  );

  INSERT INTO public.auditoria (
    tabela,
    registro_id,
    acao,
    usuario_id,
    antes,
    depois
  )
  VALUES (
    'colaboradores',
    p_colaborador_id::text,
    'classificacao_inicial',
    v_usuario,
    v_antes,
    v_depois
  );

  RETURN jsonb_build_object(
    'colaboradorId', p_colaborador_id,
    'historicoId', v_historico,
    'operacaoId', p_operacao_id,
    'categoriaId', p_categoria_id,
    'status', p_tipo,
    'gravacaoTransacionalExecutada', true
  );

END;
$funcao$;

REVOKE ALL ON FUNCTION
  excelencia_rh0034_privado_piloto.classificar_inicial_restrita(
    uuid,text,smallint,text,uuid
  )
FROM PUBLIC, anon, authenticated;


ALTER FUNCTION
  excelencia_rh0034_privado_piloto.classificar_inicial_restrita(
    uuid,text,smallint,text,uuid
  )
OWNER TO excelencia_classificacao_executor_piloto;

REVOKE ALL ON FUNCTION
  excelencia_rh0034_privado_piloto.classificar_inicial_restrita(
    uuid,text,smallint,text,uuid
  )
FROM PUBLIC, anon, authenticated,
     excelencia_rh0034_confirmador_piloto,
     excelencia_rh0034_login_piloto;


-- Componente: conciliacao-classificacao-piloto.sql.txt

CREATE FUNCTION
  excelencia_rh0034_privado_piloto.conciliar_classificacao_inicial(
    p_colaborador_id uuid,
    p_operacao_id uuid
  )
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $funcao$
DECLARE

  v_usuario uuid := auth.uid();

  v_historico public.historico_categorias%ROWTYPE;

  v_quantidade integer;

BEGIN

  IF current_database() <> 'excelencia5_piloto'
     OR v_usuario IS NULL
     OR NOT public.eh_administrador_ativo()
     OR NOT EXISTS (
       SELECT 1
       FROM public.permissoes_usuario
       WHERE usuario_id = v_usuario
         AND permissao = 'RH0034:Visualizar'
     )
     OR NOT EXISTS (
       SELECT 1
       FROM public.permissoes_usuario
       WHERE usuario_id = v_usuario
         AND permissao = 'RH0034:Editar'
     )
  THEN
    RAISE EXCEPTION 'Conciliacao nao autorizada'
      USING ERRCODE = '42501';
  END IF;

  IF p_colaborador_id IS NULL
     OR p_operacao_id IS NULL
  THEN
    RAISE EXCEPTION 'Parametros invalidos'
      USING ERRCODE = '22023';
  END IF;

  IF NOT public.pode_ler_colaborador(
    p_colaborador_id
  ) THEN
    RAISE EXCEPTION 'Colaborador nao autorizado'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_historico
  FROM public.historico_categorias
  WHERE id = p_operacao_id
    AND colaborador_id = p_colaborador_id
    AND aprovado_por = v_usuario
    AND competencia_inicio = DATE '2027-01-01';

  IF NOT FOUND THEN

    RETURN jsonb_build_object(
      'estado', 'nao_localizada',
      'confirmacaoComprovada', false,
      'reenvioAutomaticoPermitido', false
    );

  END IF;

  SELECT count(*)
  INTO v_quantidade
  FROM public.auditoria
  WHERE tabela = 'colaboradores'
    AND registro_id = p_colaborador_id::text
    AND acao = 'classificacao_inicial'
    AND usuario_id = v_usuario
    AND depois->>'historico_id' =
      p_operacao_id::text
    AND depois->>'competencia_inicio' =
      '2027-01-01'
    AND depois->>'categorizacao_status' =
      v_historico.origem
    AND depois->>'motivo' =
      v_historico.motivo
    AND (
      depois->'categoria_id'
      IS NOT DISTINCT FROM
      coalesce(
        to_jsonb(v_historico.categoria_id),
        'null'::jsonb
      )
    );

  IF v_quantidade <> 1 THEN

    RAISE EXCEPTION
      'Registro de conciliacao inconsistente';

  END IF;

  RETURN jsonb_build_object(
    'estado', 'confirmada',
    'confirmacaoComprovada', true,
    'colaboradorId', p_colaborador_id,
    'operacaoId', p_operacao_id,
    'historicoId', v_historico.id,
    'categoriaId', v_historico.categoria_id,
    'status', v_historico.origem,
    'competenciaInicio', '2027-01-01',
    'gravacaoExecutada', true,
    'reenvioAutomaticoPermitido', false
  );

END;
$funcao$;

REVOKE ALL ON FUNCTION
  excelencia_rh0034_privado_piloto.conciliar_classificacao_inicial(
    uuid,uuid
  )
FROM PUBLIC, anon, authenticated,
     excelencia_rh0034_login_piloto,
     excelencia_rh0034_confirmador_piloto;


-- Componente: encerramento-classificacao-candidato.sql.txt

CREATE TABLE
  excelencia_rh0034_privado_piloto
    .classificacoes_encerradas (
      operacao_id uuid PRIMARY KEY,
      colaborador_id uuid NOT NULL,
      usuario_id uuid NOT NULL,
      encerrada_em timestamptz NOT NULL
        DEFAULT clock_timestamp()
    );

ALTER TABLE
  excelencia_rh0034_privado_piloto
    .classificacoes_encerradas
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  excelencia_rh0034_privado_piloto
    .classificacoes_encerradas
FROM PUBLIC, anon, authenticated,
     excelencia_rh0034_login_piloto,
     excelencia_rh0034_confirmador_piloto,
     excelencia_classificacao_executor_piloto;


CREATE FUNCTION
  excelencia_rh0034_privado_piloto
    .impedir_classificacao_encerrada()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $funcao$
BEGIN

  IF EXISTS (
    SELECT 1
    FROM excelencia_rh0034_privado_piloto
      .classificacoes_encerradas e
    WHERE e.operacao_id = NEW.id
  ) THEN

    RAISE EXCEPTION
      'Operacao de classificacao encerrada'
      USING ERRCODE = '22023';

  END IF;

  RETURN NEW;

END;
$funcao$;

REVOKE ALL ON FUNCTION
  excelencia_rh0034_privado_piloto
    .impedir_classificacao_encerrada()
FROM PUBLIC, anon, authenticated,
     excelencia_rh0034_login_piloto,
     excelencia_rh0034_confirmador_piloto,
     excelencia_classificacao_executor_piloto;

CREATE TRIGGER impedir_classificacao_encerrada
BEFORE INSERT ON public.historico_categorias
FOR EACH ROW
EXECUTE FUNCTION
  excelencia_rh0034_privado_piloto
    .impedir_classificacao_encerrada();


CREATE FUNCTION
  excelencia_rh0034_privado_piloto
    .encerrar_classificacao_inicial(
      p_colaborador_id uuid,
      p_operacao_id uuid
    )
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $funcao$
DECLARE

  v_usuario uuid := auth.uid();

  v_existente record;

  v_resultado jsonb;

BEGIN

  IF current_database() <> 'excelencia5_piloto'
     OR v_usuario IS NULL
     OR p_colaborador_id IS NULL
     OR p_operacao_id IS NULL
     OR NOT public.eh_administrador_ativo()
     OR NOT public.pode_ler_colaborador(
       p_colaborador_id
     )
     OR NOT EXISTS (
       SELECT 1
       FROM public.permissoes_usuario
       WHERE usuario_id = v_usuario
       AND permissao = 'RH0034:Visualizar'
     )
     OR NOT EXISTS (
       SELECT 1
       FROM public.permissoes_usuario
       WHERE usuario_id = v_usuario
       AND permissao = 'RH0034:Editar'
     )
  THEN

    RAISE EXCEPTION
      'Encerramento nao autorizado'
      USING ERRCODE = '42501';

  END IF;

  PERFORM excelencia_rh0034_privado_piloto
    .bloquear_classificacao_inicial();

  IF auth.uid() IS DISTINCT FROM v_usuario
     OR NOT public.pode_ler_colaborador(
       p_colaborador_id
     )
  THEN

    RAISE EXCEPTION
      'Autorizacao revogada'
      USING ERRCODE = '42501';

  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.historico_categorias
    WHERE id = p_operacao_id
  ) THEN

    v_resultado :=
      excelencia_rh0034_privado_piloto
        .conciliar_classificacao_inicial(
          p_colaborador_id,
          p_operacao_id
        );

    IF v_resultado->>'estado'
      IS DISTINCT FROM 'confirmada'
    THEN

      RAISE EXCEPTION
        'Operacao inconsistente ou nao autorizada'
        USING ERRCODE = '42501';

    END IF;

    RETURN v_resultado;

  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.auditoria
    WHERE tabela = 'colaboradores'
    AND acao = 'classificacao_inicial'
    AND depois->>'historico_id' =
      p_operacao_id::text
  ) THEN

    RAISE EXCEPTION
      'Auditoria sem historico correspondente'
      USING ERRCODE = '22023';

  END IF;

  SELECT
    colaborador_id,
    usuario_id
  INTO v_existente
  FROM excelencia_rh0034_privado_piloto
    .classificacoes_encerradas
  WHERE operacao_id = p_operacao_id;

  IF FOUND THEN

    IF v_existente.colaborador_id
         IS DISTINCT FROM p_colaborador_id
       OR v_existente.usuario_id
         IS DISTINCT FROM v_usuario
    THEN

      RAISE EXCEPTION
        'Operacao nao autorizada'
        USING ERRCODE = '42501';

    END IF;

  ELSE

    INSERT INTO
      excelencia_rh0034_privado_piloto
        .classificacoes_encerradas (
          operacao_id,
          colaborador_id,
          usuario_id
        )
    VALUES (
      p_operacao_id,
      p_colaborador_id,
      v_usuario
    );

  END IF;

  RETURN jsonb_build_object(
    'estado', 'encerrada_sem_confirmacao',
    'colaboradorId', p_colaborador_id,
    'operacaoId', p_operacao_id,
    'confirmacaoComprovada', false,
    'encerramentoRegistrado', true,
    'gravacaoExecutada', false,
    'reenvioAutomaticoPermitido', false
  );

END;
$funcao$;

REVOKE ALL ON FUNCTION
  excelencia_rh0034_privado_piloto
    .encerrar_classificacao_inicial(uuid,uuid)
FROM PUBLIC, anon, authenticated,
     excelencia_rh0034_login_piloto,
     excelencia_rh0034_confirmador_piloto,
     excelencia_classificacao_executor_piloto;

GRANT EXECUTE ON FUNCTION
  excelencia_rh0034_privado_piloto
    .encerrar_classificacao_inicial(uuid,uuid)
TO excelencia_rh0034_confirmador_piloto;


-- Componente: protecao-filial-classificacao.sql.txt

CREATE FUNCTION
  excelencia_rh0034_privado_piloto
    .validar_filial_classificacao(
      p_colaborador_id uuid,
      p_filial_id uuid
    )
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $funcao$
BEGIN

  IF current_database() <> 'excelencia5_piloto'
     OR auth.uid() IS NULL
     OR p_colaborador_id IS NULL
     OR p_filial_id IS NULL
     OR NOT public.eh_administrador_ativo()
     OR NOT public.pode_ler_filial(p_filial_id)
     OR NOT public.pode_ler_colaborador(p_colaborador_id)
     OR NOT EXISTS (
       SELECT 1
       FROM public.permissoes_usuario
       WHERE usuario_id = auth.uid()
       AND permissao = 'RH0034:Visualizar'
     )
     OR NOT EXISTS (
       SELECT 1
       FROM public.permissoes_usuario
       WHERE usuario_id = auth.uid()
       AND permissao = 'RH0034:Editar'
     )
     OR NOT EXISTS (
       SELECT 1
       FROM public.colaboradores c
       WHERE c.id = p_colaborador_id
       AND c.filial_id = p_filial_id
     )
  THEN

    RAISE EXCEPTION
      'Filial ou operacao nao autorizada'
      USING ERRCODE = '42501';

  END IF;

  RETURN true;

END;
$funcao$;


CREATE FUNCTION
  excelencia_rh0034_privado_piloto
    .confirmar_classificacao_vinculada(
      p_colaborador_id uuid,
      p_tipo text,
      p_categoria_id smallint,
      p_motivo text,
      p_operacao_id uuid,
      p_filial_id uuid
    )
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $funcao$
BEGIN

  PERFORM excelencia_rh0034_privado_piloto
    .bloquear_classificacao_inicial();

  PERFORM excelencia_rh0034_privado_piloto
    .validar_filial_classificacao(
      p_colaborador_id,
      p_filial_id
    );

  RETURN excelencia_rh0034_privado_piloto
    .classificar_inicial_restrita(
      p_colaborador_id,
      p_tipo,
      p_categoria_id,
      p_motivo,
      p_operacao_id
    );

END;
$funcao$;


CREATE FUNCTION
  excelencia_rh0034_privado_piloto
    .conciliar_classificacao_vinculada(
      p_colaborador_id uuid,
      p_operacao_id uuid,
      p_filial_id uuid
    )
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $funcao$
BEGIN

  PERFORM excelencia_rh0034_privado_piloto
    .validar_filial_classificacao(
      p_colaborador_id,
      p_filial_id
    );

  RETURN excelencia_rh0034_privado_piloto
    .conciliar_classificacao_inicial(
      p_colaborador_id,
      p_operacao_id
    );

END;
$funcao$;


CREATE FUNCTION
  excelencia_rh0034_privado_piloto
    .encerrar_classificacao_vinculada(
      p_colaborador_id uuid,
      p_operacao_id uuid,
      p_filial_id uuid
    )
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $funcao$
BEGIN

  PERFORM excelencia_rh0034_privado_piloto
    .bloquear_classificacao_inicial();

  PERFORM excelencia_rh0034_privado_piloto
    .validar_filial_classificacao(
      p_colaborador_id,
      p_filial_id
    );

  RETURN excelencia_rh0034_privado_piloto
    .encerrar_classificacao_inicial(
      p_colaborador_id,
      p_operacao_id
    );

END;
$funcao$;


REVOKE ALL ON FUNCTION
  excelencia_rh0034_privado_piloto
    .validar_filial_classificacao(uuid,uuid)
FROM PUBLIC, anon, authenticated,
     excelencia_rh0034_login_piloto,
     excelencia_rh0034_confirmador_piloto,
     excelencia_classificacao_executor_piloto;

REVOKE ALL ON FUNCTION
  excelencia_rh0034_privado_piloto
    .confirmar_classificacao_vinculada(
      uuid,text,smallint,text,uuid,uuid
    )
FROM PUBLIC, anon, authenticated,
     excelencia_rh0034_login_piloto,
     excelencia_classificacao_executor_piloto;

REVOKE ALL ON FUNCTION
  excelencia_rh0034_privado_piloto
    .conciliar_classificacao_vinculada(uuid,uuid,uuid)
FROM PUBLIC, anon, authenticated,
     excelencia_rh0034_login_piloto,
     excelencia_classificacao_executor_piloto;

REVOKE ALL ON FUNCTION
  excelencia_rh0034_privado_piloto
    .encerrar_classificacao_vinculada(uuid,uuid,uuid)
FROM PUBLIC, anon, authenticated,
     excelencia_rh0034_login_piloto,
     excelencia_classificacao_executor_piloto;


GRANT EXECUTE ON FUNCTION
  excelencia_rh0034_privado_piloto
    .confirmar_classificacao_vinculada(
      uuid,text,smallint,text,uuid,uuid
    )
TO excelencia_rh0034_confirmador_piloto;

GRANT EXECUTE ON FUNCTION
  excelencia_rh0034_privado_piloto
    .conciliar_classificacao_vinculada(uuid,uuid,uuid)
TO excelencia_rh0034_confirmador_piloto;

GRANT EXECUTE ON FUNCTION
  excelencia_rh0034_privado_piloto
    .encerrar_classificacao_vinculada(uuid,uuid,uuid)
TO excelencia_rh0034_confirmador_piloto;


-- Impedir acesso direto aos contratos anteriores.

REVOKE EXECUTE ON FUNCTION
  excelencia_rh0034_privado_piloto
    .classificar_inicial_restrita(
      uuid,text,smallint,text,uuid
    )
FROM excelencia_rh0034_confirmador_piloto;

REVOKE EXECUTE ON FUNCTION
  excelencia_rh0034_privado_piloto
    .conciliar_classificacao_inicial(uuid,uuid)
FROM excelencia_rh0034_confirmador_piloto;

REVOKE EXECUTE ON FUNCTION
  excelencia_rh0034_privado_piloto
    .encerrar_classificacao_inicial(uuid,uuid)
FROM excelencia_rh0034_confirmador_piloto;


DO $$
BEGIN

  IF NOT has_function_privilege(
    'excelencia_rh0034_confirmador_piloto',
    'excelencia_rh0034_privado_piloto.confirmar_classificacao_vinculada(uuid,text,smallint,text,uuid,uuid)',
    'EXECUTE'
  ) THEN

    RAISE EXCEPTION 'ACL de confirmacao inconsistente';

  END IF;

  IF NOT has_function_privilege(
    'excelencia_rh0034_confirmador_piloto',
    'excelencia_rh0034_privado_piloto.conciliar_classificacao_vinculada(uuid,uuid,uuid)',
    'EXECUTE'
  ) THEN

    RAISE EXCEPTION 'ACL de conciliacao inconsistente';

  END IF;

  IF NOT has_function_privilege(
    'excelencia_rh0034_confirmador_piloto',
    'excelencia_rh0034_privado_piloto.encerrar_classificacao_vinculada(uuid,uuid,uuid)',
    'EXECUTE'
  ) THEN

    RAISE EXCEPTION 'ACL de encerramento inconsistente';

  END IF;

  IF has_function_privilege(
    'excelencia_rh0034_confirmador_piloto',
    'excelencia_rh0034_privado_piloto.classificar_inicial_restrita(uuid,text,smallint,text,uuid)',
    'EXECUTE'
  ) THEN

    RAISE EXCEPTION 'Acesso direto a funcao interna';

  END IF;

  RAISE NOTICE 'APROVADO: ACL final do instalador';

END;
$$;

COMMIT;
