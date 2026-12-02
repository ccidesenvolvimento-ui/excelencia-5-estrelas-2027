-- EXCELENCIA 2027 - TESTE 12Z.13.4.15.1
-- SOMENTE POSTGRESQL DESCARTAVEL DO CI.
-- Nenhum GRANT permanente.
-- Todas as fixtures revertidas por ROLLBACK.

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

  IF has_function_privilege(
    'authenticated',
    'excelencia_notas_privado_ci.confirmar_preparacao_notas_interna(text,text,jsonb,text,text,text,text)',
    'EXECUTE'
  ) OR has_function_privilege(
    'anon',
    'excelencia_notas_privado_ci.confirmar_preparacao_notas_interna(text,text,jsonb,text,text,text,text)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Funcao exposta indevidamente';
  END IF;

  IF has_function_privilege(
    'authenticated',
    'public.confirmar_importacao_notas_pilares(text,jsonb,text,text)',
    'EXECUTE'
  ) OR has_function_privilege(
    'anon',
    'public.confirmar_importacao_notas_pilares(text,jsonb,text,text)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'RPC anterior exposta';
  END IF;

  RAISE NOTICE 'APROVADO: funcoes internas bloqueadas';
END $$;

INSERT INTO auth.users (id) VALUES
('84000000-0000-4000-8000-000000000001');

INSERT INTO public.perfis (
  usuario_id, nome, administrador, ativo
) VALUES (
  '84000000-0000-4000-8000-000000000001',
  'Importador CI 12Z1343', false, true
);

INSERT INTO public.permissoes_usuario (
  usuario_id, permissao
) VALUES (
  '84000000-0000-4000-8000-000000000001',
  'importar:produtividade'
);

INSERT INTO public.empresas (
  id, codigo, nome
) VALUES (
  '84000000-0000-4000-8000-000000000010',
  'CI1343', 'Empresa ficticia'
);

INSERT INTO public.filiais (
  id, empresa_id, codigo, nome, ativa
) VALUES (
  '84000000-0000-4000-8000-000000000011',
  '84000000-0000-4000-8000-000000000010',
  'CI43', 'Filial ficticia', true
);

INSERT INTO public.filiais_usuario (
  usuario_id, filial_id
) VALUES (
  '84000000-0000-4000-8000-000000000001',
  '84000000-0000-4000-8000-000000000011'
);

INSERT INTO public.colaboradores (
  id, empresa_id, filial_id,
  matricula, nome,
  participa_programa,
  categoria_id, categorizacao_status
) VALUES
(
  '84000000-0000-4000-8000-000000000021',
  '84000000-0000-4000-8000-000000000010',
  '84000000-0000-4000-8000-000000000011',
  'CI43A', 'Motorista ficticio A',
  true, 1, 'manual'
),
(
  '84000000-0000-4000-8000-000000000022',
  '84000000-0000-4000-8000-000000000010',
  '84000000-0000-4000-8000-000000000011',
  'CI43B', 'Motorista ficticio B',
  true, 1, 'manual'
);

INSERT INTO public.historico_categorias (
  colaborador_id, categoria_id, origem,
  competencia_inicio
) VALUES
(
  '84000000-0000-4000-8000-000000000021',
  1, 'manual', DATE '2027-01-01'
),
(
  '84000000-0000-4000-8000-000000000022',
  1, 'manual', DATE '2027-01-01'
);

-- Nota existente usada para provocar falha
-- depois de uma tentativa de inclusao nova.
INSERT INTO public.notas_mensais (
  colaborador_id, competencia,
  estrela, nota, origem
) VALUES (
  '84000000-0000-4000-8000-000000000022',
  DATE '2027-01-01',
  'produtividade', 65, 'planilha'
);


-- Segundo usuario, autorizado para o mesmo pilar.
-- Ainda assim, nao pode consumir preparacao alheia.

INSERT INTO auth.users(id)
VALUES ('84000000-0000-4000-8000-000000000002');

INSERT INTO public.perfis(
  usuario_id, nome, administrador, ativo
)
VALUES (
  '84000000-0000-4000-8000-000000000002',
  'Segundo importador ficticio', false, true
);

INSERT INTO public.permissoes_usuario(
  usuario_id, permissao
)
VALUES (
  '84000000-0000-4000-8000-000000000002',
  'importar:produtividade'
);

INSERT INTO public.filiais_usuario(
  usuario_id, filial_id
)
VALUES (
  '84000000-0000-4000-8000-000000000002',
  '84000000-0000-4000-8000-000000000011'
);

-- Preparacoes ficticias.
-- Mesmo instante de referencia para criacao e expiracao.

INSERT INTO public.preparacoes_notas(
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
SELECT
  repeat(x.id, 32),
  '84000000-0000-4000-8000-000000000001'::uuid,
  'produtividade',
  x.arquivo,
  repeat(x.id, 64),
  repeat('c', 64),
  repeat('d', 64),
  x.quantidade,
  statement_timestamp() -
    CASE WHEN x.expirada
      THEN interval '6 minutes'
      ELSE interval '0 seconds'
    END,
  statement_timestamp() +
    CASE WHEN x.expirada
      THEN interval '-1 minute'
      ELSE interval '5 minutes'
    END
FROM (
  VALUES
    ('a', 'sucesso-ci.xlsx', 1, false),
    ('b', 'rollback-ci.xlsx', 2, false),
    ('e', 'expirada-ci.xlsx', 1, true)
) AS x(id, arquivo, quantidade, expirada);

SELECT set_config(
  'request.jwt.claim.sub',
  '84000000-0000-4000-8000-000000000001',
  true
);


-- Adaptador temporario exclusivo do teste.
-- A chamada operacional acontece como confirmador.
-- O papel original e restaurado apos a chamada.

CREATE FUNCTION pg_temp.confirmar_com_papel_restrito(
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
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_resultado jsonb;
BEGIN
  SET LOCAL ROLE excelencia_notas_confirmador_ci;

  IF current_user <>
    'excelencia_notas_confirmador_ci'
  THEN
    RAISE EXCEPTION 'Papel restrito nao assumido';
  END IF;

  v_resultado :=
    excelencia_notas_privado_ci.confirmar_preparacao_notas_interna(
      p_identificador,
      p_tipo,
      p_registros,
      p_arquivo_nome,
      p_sha256,
      p_resumo_registros,
      p_assinatura_vinculo
    );

  RESET ROLE;

  RETURN v_resultado;
END;
$$;

REVOKE ALL ON FUNCTION
  pg_temp.confirmar_com_papel_restrito(
    text,text,jsonb,text,text,text,text
  )
FROM PUBLIC;

DO $$
DECLARE
  v_usuario uuid :=
    '84000000-0000-4000-8000-000000000001';

  v_pessoa_a uuid :=
    '84000000-0000-4000-8000-000000000021';

  v_pessoa_b uuid :=
    '84000000-0000-4000-8000-000000000022';

  v_filial uuid :=
    '84000000-0000-4000-8000-000000000011';

  v_nova jsonb;
  v_existente jsonb;
  v_lote jsonb;
  v_resultado jsonb;
  v_importacao uuid;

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

  v_lote := jsonb_build_array(v_nova);

  -- CENARIO 1: preparacao inexistente.

  BEGIN
    PERFORM pg_temp.confirmar_com_papel_restrito(
      repeat('f', 32),
      'produtividade',
      v_lote,
      'sucesso-ci.xlsx',
      repeat('a', 64),
      repeat('c', 64),
      repeat('d', 64)
    );

    RAISE EXCEPTION 'Preparacao inexistente aceita';

  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'APROVADO: preparacao inexistente bloqueada';
  END;

  -- CENARIO 2: usuario divergente.

  PERFORM set_config(
    'request.jwt.claim.sub',
    '84000000-0000-4000-8000-000000000002',
    true
  );

  BEGIN
    PERFORM pg_temp.confirmar_com_papel_restrito(
      repeat('a', 32),
      'produtividade',
      v_lote,
      'sucesso-ci.xlsx',
      repeat('a', 64),
      repeat('c', 64),
      repeat('d', 64)
    );

    RAISE EXCEPTION 'Preparacao alheia aceita';

  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'APROVADO: usuario divergente bloqueado';
  END;

  PERFORM set_config(
    'request.jwt.claim.sub',
    v_usuario::text,
    true
  );

  -- CENARIO 3: preparacao expirada.

  BEGIN
    PERFORM pg_temp.confirmar_com_papel_restrito(
      repeat('e', 32),
      'produtividade',
      v_lote,
      'expirada-ci.xlsx',
      repeat('e', 64),
      repeat('c', 64),
      repeat('d', 64)
    );

    RAISE EXCEPTION 'Preparacao expirada aceita';

  EXCEPTION WHEN invalid_parameter_value THEN
    RAISE NOTICE 'APROVADO: preparacao expirada bloqueada';
  END;

  -- CENARIO 4: hash divergente.

  BEGIN
    PERFORM pg_temp.confirmar_com_papel_restrito(
      repeat('a', 32),
      'produtividade',
      v_lote,
      'sucesso-ci.xlsx',
      repeat('9', 64),
      repeat('c', 64),
      repeat('d', 64)
    );

    RAISE EXCEPTION 'Hash divergente aceito';

  EXCEPTION WHEN invalid_parameter_value THEN
    RAISE NOTICE 'APROVADO: hash divergente bloqueado';
  END;

  -- CENARIO 5: assinatura divergente.

  BEGIN
    PERFORM pg_temp.confirmar_com_papel_restrito(
      repeat('a', 32),
      'produtividade',
      v_lote,
      'sucesso-ci.xlsx',
      repeat('a', 64),
      repeat('c', 64),
      repeat('9', 64)
    );

    RAISE EXCEPTION 'Assinatura divergente aceita';

  EXCEPTION WHEN invalid_parameter_value THEN
    RAISE NOTICE 'APROVADO: assinatura divergente bloqueada';
  END;

  -- CENARIO 6: lote parcialmente conflitante.

  BEGIN
    PERFORM pg_temp.confirmar_com_papel_restrito(
      repeat('b', 32),
      'produtividade',
      jsonb_build_array(v_nova, v_existente),
      'rollback-ci.xlsx',
      repeat('b', 64),
      repeat('c', 64),
      repeat('d', 64)
    );

    RAISE EXCEPTION 'Lote conflitante aceito';

  EXCEPTION WHEN unique_violation THEN
    RAISE NOTICE 'APROVADO: lote conflitante rejeitado';
  END;

  IF current_user <> 'excelencia5_app' THEN
    RAISE EXCEPTION 'Papel de verificacao incorreto';
  END IF;

  -- Nenhuma escrita pode ter sobrevivido
  -- aos seis cenarios negativos.

  IF EXISTS (
    SELECT 1
    FROM public.notas_mensais
    WHERE colaborador_id = v_pessoa_a
      AND estrela = 'produtividade'
  ) OR EXISTS (
    SELECT 1
    FROM public.importacoes
    WHERE criado_por = v_usuario
  ) OR EXISTS (
    SELECT 1
    FROM public.auditoria
    WHERE usuario_id = v_usuario
      AND acao = 'importacao_nota_inclusao'
  ) OR EXISTS (
    SELECT 1
    FROM public.preparacoes_notas
    WHERE usuario_id = v_usuario
      AND (
        consumido_em IS NOT NULL
        OR importacao_id IS NOT NULL
      )
  ) THEN
    RAISE EXCEPTION 'Rollback operacional incompleto';
  END IF;

  RAISE NOTICE 'APROVADO: rollback integral dos cenarios negativos';

  -- CENARIO 7: confirmacao valida.

  v_resultado :=
    pg_temp.confirmar_com_papel_restrito(
      repeat('a', 32),
      'produtividade',
      v_lote,
      'sucesso-ci.xlsx',
      repeat('a', 64),
      repeat('c', 64),
      repeat('d', 64)
    );

  IF (v_resultado->>'inseridos')::integer
       IS DISTINCT FROM 1
     OR (v_resultado->>'preparacaoConsumida')::boolean
       IS DISTINCT FROM true
     OR (v_resultado->>'gravacaoExecutada')::boolean
       IS DISTINCT FROM true
     OR v_resultado->>'preparacaoId'
       IS DISTINCT FROM repeat('a', 32)
  THEN
    RAISE EXCEPTION 'Resposta transacional inconsistente';
  END IF;

  IF current_user <> 'excelencia5_app' THEN
    RAISE EXCEPTION 'Papel de verificacao incorreto';
  END IF;

  v_importacao :=
    (v_resultado->>'importacaoId')::uuid;

  IF v_importacao IS NULL THEN
    RAISE EXCEPTION 'Importacao ausente';
  END IF;

  IF (
    SELECT count(*)
    FROM public.preparacoes_notas
    WHERE identificador = repeat('a', 32)
      AND usuario_id = v_usuario
      AND importacao_id = v_importacao
      AND consumido_em IS NOT NULL
      AND consumido_em < expira_em
  ) <> 1 THEN
    RAISE EXCEPTION 'Consumo nao confirmado';
  END IF;

  IF (
    SELECT count(*)
    FROM public.importacoes
    WHERE id = v_importacao
      AND criado_por = v_usuario
      AND estado = 'confirmada'
  ) <> 1 THEN
    RAISE EXCEPTION 'Importacao inconsistente';
  END IF;

  IF (
    SELECT count(*)
    FROM public.notas_mensais
    WHERE colaborador_id = v_pessoa_a
      AND competencia = DATE '2027-01-01'
      AND estrela = 'produtividade'
      AND nota = 88
      AND importacao_id = v_importacao
  ) <> 1 THEN
    RAISE EXCEPTION 'Nota inconsistente';
  END IF;

  IF (
    SELECT count(*)
    FROM public.auditoria
    WHERE usuario_id = v_usuario
      AND acao = 'importacao_nota_inclusao'
      AND depois->>'importacao_id' =
        v_importacao::text
  ) <> 1 THEN
    RAISE EXCEPTION 'Auditoria inconsistente';
  END IF;

  RAISE NOTICE 'APROVADO: nota, auditoria, importacao e consumo vinculados';

  -- CENARIO 8: tentativa de reutilizacao.

  BEGIN
    PERFORM pg_temp.confirmar_com_papel_restrito(
      repeat('a', 32),
      'produtividade',
      v_lote,
      'sucesso-ci.xlsx',
      repeat('a', 64),
      repeat('c', 64),
      repeat('d', 64)
    );

    RAISE EXCEPTION 'Reutilizacao aceita';

  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM IS DISTINCT FROM
      'Preparacao indisponivel'
    THEN
      RAISE;
    END IF;

    RAISE NOTICE
      'APROVADO: reutilizacao bloqueada pela RLS';
  END;

  IF current_user <> 'excelencia5_app' THEN
    RAISE EXCEPTION 'Papel de verificacao incorreto';
  END IF;

  IF (
    SELECT count(*)
    FROM public.importacoes
    WHERE criado_por = v_usuario
  ) <> 1 THEN
    RAISE EXCEPTION 'Importacao adicional indevida';
  END IF;

  IF (
    SELECT count(*)
    FROM public.notas_mensais
    WHERE colaborador_id = v_pessoa_b
      AND estrela = 'produtividade'
      AND nota = 65
  ) <> 1 THEN
    RAISE EXCEPTION 'Nota preexistente alterada';
  END IF;

  RAISE NOTICE 'APROVADO: confirmacao preparada atomica';
END $$;

ROLLBACK;
