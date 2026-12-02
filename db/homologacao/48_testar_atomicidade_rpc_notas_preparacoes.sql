-- EXCELENCIA 2027 - ETAPA 12Z.13.4.3
-- SOMENTE CI COM POSTGRESQL DESCARTAVEL.
--
-- Executa a RPC real com dados ficticios.
-- A preparacao ainda e temporaria.
-- A transacao inteira termina em ROLLBACK.
-- NAO E MIGRATION. NAO APLICAR EM PRODUCAO.

BEGIN;

DO $$
BEGIN
  IF current_database()
      <> 'excelencia5_homologacao'
    OR current_setting(
      'excelencia.ci_descartavel', true
    ) IS DISTINCT FROM 'true'
  THEN
    RAISE EXCEPTION
      'Exige PostgreSQL descartavel de CI';
  END IF;

  IF has_function_privilege(
    'authenticated',
    'public.confirmar_importacao_notas_pilares(text,jsonb,text,text)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION
      'RPC ja possui EXECUTE indevido';
  END IF;
END $$;

CREATE TEMP TABLE preparacoes_12z1343 (
  identificador text PRIMARY KEY,
  usuario_id uuid NOT NULL,
  tipo text NOT NULL,
  sha256 text NOT NULL,
  expira_em timestamptz NOT NULL,
  consumido boolean NOT NULL DEFAULT false,
  importacao_id uuid
) ON COMMIT DROP;

-- Permissoes somente para a tabela temporaria,
-- revertidas no encerramento desta transacao.
GRANT SELECT, UPDATE ON
  pg_temp.preparacoes_12z1343
TO authenticated;

INSERT INTO auth.users (id) VALUES
('76000000-0000-4000-8000-000000000001');

INSERT INTO public.perfis (
  usuario_id, nome, administrador, ativo
) VALUES (
  '76000000-0000-4000-8000-000000000001',
  'Importador CI 12Z1343', false, true
);

INSERT INTO public.permissoes_usuario (
  usuario_id, permissao
) VALUES (
  '76000000-0000-4000-8000-000000000001',
  'importar:produtividade'
);

INSERT INTO public.empresas (
  id, codigo, nome
) VALUES (
  '76000000-0000-4000-8000-000000000010',
  'CI1343', 'Empresa ficticia'
);

INSERT INTO public.filiais (
  id, empresa_id, codigo, nome, ativa
) VALUES (
  '76000000-0000-4000-8000-000000000011',
  '76000000-0000-4000-8000-000000000010',
  'CI43', 'Filial ficticia', true
);

INSERT INTO public.filiais_usuario (
  usuario_id, filial_id
) VALUES (
  '76000000-0000-4000-8000-000000000001',
  '76000000-0000-4000-8000-000000000011'
);

INSERT INTO public.colaboradores (
  id, empresa_id, filial_id,
  matricula, nome,
  participa_programa,
  categoria_id, categorizacao_status
) VALUES
(
  '76000000-0000-4000-8000-000000000021',
  '76000000-0000-4000-8000-000000000010',
  '76000000-0000-4000-8000-000000000011',
  'CI43A', 'Motorista ficticio A',
  true, 1, 'manual'
),
(
  '76000000-0000-4000-8000-000000000022',
  '76000000-0000-4000-8000-000000000010',
  '76000000-0000-4000-8000-000000000011',
  'CI43B', 'Motorista ficticio B',
  true, 1, 'manual'
);

INSERT INTO public.historico_categorias (
  colaborador_id, categoria_id, origem,
  competencia_inicio
) VALUES
(
  '76000000-0000-4000-8000-000000000021',
  1, 'manual', DATE '2027-01-01'
),
(
  '76000000-0000-4000-8000-000000000022',
  1, 'manual', DATE '2027-01-01'
);

-- Nota existente usada para provocar falha
-- depois de uma tentativa de inclusao nova.
INSERT INTO public.notas_mensais (
  colaborador_id, competencia,
  estrela, nota, origem
) VALUES (
  '76000000-0000-4000-8000-000000000022',
  DATE '2027-01-01',
  'produtividade', 65, 'planilha'
);

INSERT INTO pg_temp.preparacoes_12z1343 (
  identificador, usuario_id,
  tipo, sha256, expira_em
) VALUES
(
  'falha-ci-1343',
  '76000000-0000-4000-8000-000000000001',
  'produtividade',
  repeat('a', 64),
  clock_timestamp() + interval '5 minutes'
),
(
  'sucesso-ci-1343',
  '76000000-0000-4000-8000-000000000001',
  'produtividade',
  repeat('b', 64),
  clock_timestamp() + interval '5 minutes'
);

-- Concessao EXCLUSIVA dentro da transacao de teste.
GRANT EXECUTE ON FUNCTION
  public.confirmar_importacao_notas_pilares(
    text, jsonb, text, text
  )
TO authenticated;

SET LOCAL ROLE authenticated;

SELECT set_config(
  'request.jwt.claim.sub',
  '76000000-0000-4000-8000-000000000001',
  true
);

DO $$
DECLARE
  v_usuario uuid :=
    '76000000-0000-4000-8000-000000000001';

  v_filial uuid :=
    '76000000-0000-4000-8000-000000000011';

  v_pessoa_a uuid :=
    '76000000-0000-4000-8000-000000000021';

  v_pessoa_b uuid :=
    '76000000-0000-4000-8000-000000000022';

  v_nova jsonb;
  v_existente jsonb;
  v_resultado jsonb;
  v_importacao uuid;
  v_linhas integer;
  v_falha boolean := false;
BEGIN
  v_nova := jsonb_build_object(
    'linha', 3,
    'colaboradorId', v_pessoa_a,
    'filialId', v_filial,
    'competencia', '2027-01-01',
    'segmento', 'Florestal',
    'nota', 88,
    'fonteDirigibilidade', NULL
  );

  v_existente := jsonb_build_object(
    'linha', 4,
    'colaboradorId', v_pessoa_b,
    'filialId', v_filial,
    'competencia', '2027-01-01',
    'segmento', 'Florestal',
    'nota', 65,
    'fonteDirigibilidade', NULL
  );

  -- A RPC deve rejeitar a segunda nota.
  -- O consumo e a primeira insercao precisam
  -- ser revertidos pela subtransacao.
  BEGIN
    UPDATE pg_temp.preparacoes_12z1343
    SET consumido = true
    WHERE identificador = 'falha-ci-1343'
      AND usuario_id = v_usuario
      AND tipo = 'produtividade'
      AND sha256 = repeat('a', 64)
      AND consumido = false
      AND expira_em > clock_timestamp();

    GET DIAGNOSTICS v_linhas = ROW_COUNT;

    IF v_linhas <> 1 THEN
      RAISE EXCEPTION
        'Preparacao ficticia indisponivel'
        USING ERRCODE = '22023';
    END IF;

    PERFORM public.confirmar_importacao_notas_pilares(
      'produtividade',
      jsonb_build_array(v_nova, v_existente),
      'falha-ci1343.xlsx',
      repeat('a', 64)
    );

    RAISE EXCEPTION
      'Lote conflitante aceito'
      USING ERRCODE = '22023';

  EXCEPTION WHEN unique_violation THEN
    v_falha := true;
  END;

  IF NOT v_falha THEN
    RAISE EXCEPTION
      'Falha esperada nao detectada';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_temp.preparacoes_12z1343
    WHERE identificador = 'falha-ci-1343'
      AND consumido = true
  ) THEN
    RAISE EXCEPTION 'Consumo nao revertido';
  END IF;

  -- Verificacao das tabelas operacionais sera
  -- feita pelo proprietario, apos RESET ROLE.
  RAISE NOTICE
    'Rollback executado; verificacao interna pendente';

  -- Novo consumo e confirmacao bem-sucedida.
  UPDATE pg_temp.preparacoes_12z1343
  SET consumido = true
  WHERE identificador = 'sucesso-ci-1343'
    AND usuario_id = v_usuario
    AND tipo = 'produtividade'
    AND sha256 = repeat('b', 64)
    AND consumido = false
    AND expira_em > clock_timestamp();

  GET DIAGNOSTICS v_linhas = ROW_COUNT;

  IF v_linhas <> 1 THEN
    RAISE EXCEPTION
      'Consumo positivo falhou';
  END IF;

  v_resultado :=
    public.confirmar_importacao_notas_pilares(
      'produtividade',
      jsonb_build_array(v_nova),
      'sucesso-ci1343.xlsx',
      repeat('b', 64)
    );

  IF (v_resultado->>'inseridos')::integer <> 1
     OR (v_resultado->>'gravacaoExecutada')::boolean
       IS NOT TRUE
  THEN
    RAISE EXCEPTION
      'Resultado da RPC invalido';
  END IF;

  v_importacao :=
    (v_resultado->>'importacaoId')::uuid;

  UPDATE pg_temp.preparacoes_12z1343
  SET importacao_id = v_importacao
  WHERE identificador = 'sucesso-ci-1343'
    AND consumido = true;

  GET DIAGNOSTICS v_linhas = ROW_COUNT;

  IF v_linhas <> 1 THEN
    RAISE EXCEPTION
      'Vinculo de importacao nao registrado';
  END IF;

  -- Verificacao das tabelas operacionais sera
  -- feita pelo proprietario, apos RESET ROLE.

  -- Mesmo envelope nao pode confirmar novamente.
  UPDATE pg_temp.preparacoes_12z1343
  SET consumido = true
  WHERE identificador = 'sucesso-ci-1343'
    AND usuario_id = v_usuario
    AND consumido = false
    AND expira_em > clock_timestamp();

  GET DIAGNOSTICS v_linhas = ROW_COUNT;

  IF v_linhas <> 0 THEN
    RAISE EXCEPTION 'Replay autorizado';
  END IF;

  RAISE NOTICE
    'APROVADO: consumo e RPC na mesma transacao';
  RAISE NOTICE
    'APROVADO: nota e auditoria vinculadas';
  RAISE NOTICE
    'APROVADO: replay bloqueado';
END $$;

RESET ROLE;

-- Verificacoes internas exclusivamente como
-- proprietario do PostgreSQL descartavel.
-- Nao concede SELECT ao usuario authenticated.
DO $$
DECLARE
  v_usuario uuid :=
    '76000000-0000-4000-8000-000000000001';

  v_pessoa_a uuid :=
    '76000000-0000-4000-8000-000000000021';

  v_importacao uuid;
BEGIN
  IF current_database()
     <> 'excelencia5_homologacao'
     OR current_setting(
       'excelencia.ci_descartavel', true
     ) IS DISTINCT FROM 'true'
  THEN
    RAISE EXCEPTION 'Destino de teste incorreto';
  END IF;

  IF current_user <> 'excelencia5_app' THEN
    RAISE EXCEPTION
      'Verificacao requer proprietario de CI';
  END IF;

  -- A tentativa que falhou nao pode ter deixado
  -- consumo, importacao, nota ou auditoria.
  IF EXISTS (
    SELECT 1
    FROM pg_temp.preparacoes_12z1343
    WHERE identificador = 'falha-ci-1343'
      AND consumido = true
  ) OR EXISTS (
    SELECT 1
    FROM public.notas_mensais
    WHERE colaborador_id = v_pessoa_a
      AND competencia = DATE '2027-01-01'
      AND estrela = 'produtividade'
      AND nota = 88
      AND importacao_id IN (
        SELECT id FROM public.importacoes
        WHERE sha256 = repeat('a', 64)
      )
  ) OR EXISTS (
    SELECT 1
    FROM public.importacoes
    WHERE criado_por = v_usuario
      AND sha256 = repeat('a', 64)
  ) OR EXISTS (
    SELECT 1
    FROM public.auditoria
    WHERE usuario_id = v_usuario
      AND acao = 'importacao_nota_inclusao'
      AND depois->>'importacao_id' IN (
        SELECT id::text
        FROM public.importacoes
        WHERE sha256 = repeat('a', 64)
      )
  ) THEN
    RAISE EXCEPTION
      'Rollback operacional incompleto';
  END IF;

  -- Deve haver exatamente uma importacao
  -- confirmada no cenario positivo.
  SELECT id INTO STRICT v_importacao
  FROM public.importacoes
  WHERE criado_por = v_usuario
    AND sha256 = repeat('b', 64)
    AND estado = 'confirmada';

  IF (
    SELECT count(*)
    FROM public.notas_mensais
    WHERE colaborador_id = v_pessoa_a
      AND competencia = DATE '2027-01-01'
      AND estrela = 'produtividade'
      AND nota = 88
      AND importacao_id = v_importacao
  ) <> 1 THEN
    RAISE EXCEPTION
      'Nota positiva inconsistente';
  END IF;

  IF (
    SELECT count(*)
    FROM public.auditoria
    WHERE usuario_id = v_usuario
      AND acao = 'importacao_nota_inclusao'
      AND depois->>'importacao_id' = v_importacao::text
  ) <> 1 THEN
    RAISE EXCEPTION
      'Auditoria positiva inconsistente';
  END IF;

  IF (
    SELECT count(*)
    FROM pg_temp.preparacoes_12z1343
    WHERE identificador = 'sucesso-ci-1343'
      AND consumido = true
      AND importacao_id = v_importacao
  ) <> 1 THEN
    RAISE EXCEPTION
      'Preparacao positiva inconsistente';
  END IF;

  RAISE NOTICE
    'APROVADO: rollback operacional verificado';
  RAISE NOTICE
    'APROVADO: nota e auditoria consistentes';
  RAISE NOTICE
    'APROVADO: consumo vinculado a importacao';
END $$;

-- Descarta fixtures, GRANT e alteracoes operacionais.
ROLLBACK;
