-- EXCLUSIVAMENTE CI com PostgreSQL descartavel.
-- Dados ficticios. Transacao revertida integralmente.
-- A permissao EXECUTE e temporaria dentro deste BEGIN.
BEGIN;

DO $$
BEGIN
  IF has_function_privilege(
    'authenticated',
    'public.confirmar_importacao_notas_pilares(text,jsonb,text,text)',
    'EXECUTE'
  ) OR has_function_privilege(
    'anon',
    'public.confirmar_importacao_notas_pilares(text,jsonb,text,text)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'RPC foi publicada com EXECUTE indevido';
  END IF;

  IF has_table_privilege(
    'authenticated','public.notas_mensais','INSERT'
  ) OR has_table_privilege(
    'authenticated','public.importacoes','INSERT'
  ) OR has_table_privilege(
    'authenticated','public.auditoria','INSERT'
  ) THEN
    RAISE EXCEPTION 'Escrita direta indevidamente concedida';
  END IF;
END $$;

INSERT INTO auth.users(id) VALUES
('75000000-0000-4000-8000-000000000001'),
('75000000-0000-4000-8000-000000000002'),
('75000000-0000-4000-8000-000000000003');

INSERT INTO public.perfis(
  usuario_id,nome,administrador,ativo
) VALUES
('75000000-0000-4000-8000-000000000001',
 'Importador ficticio',false,true),
('75000000-0000-4000-8000-000000000002',
 'Usuario sem permissao',false,true),
('75000000-0000-4000-8000-000000000003',
 'Importador inativo',false,false);

INSERT INTO public.permissoes_usuario(
  usuario_id,permissao
)
SELECT
  '75000000-0000-4000-8000-000000000001',
  'importar:' || tipo
FROM unnest(ARRAY[
  'produtividade','dirigibilidade','jornada','treinamentos'
]) AS tipo;

INSERT INTO public.permissoes_usuario(
  usuario_id,permissao
)
VALUES
('75000000-0000-4000-8000-000000000003',
 'importar:produtividade');

INSERT INTO public.empresas(id,codigo,nome) VALUES
('75000000-0000-4000-8000-000000000010',
 'E75','Empresa de teste');

INSERT INTO public.filiais(
  id,empresa_id,codigo,nome,ativa
) VALUES
('75000000-0000-4000-8000-000000000011',
 '75000000-0000-4000-8000-000000000010',
 'A75','Filial A',true),
('75000000-0000-4000-8000-000000000012',
 '75000000-0000-4000-8000-000000000010',
 'B75','Filial B',true);

INSERT INTO public.filiais_usuario(
  usuario_id,filial_id
) VALUES
('75000000-0000-4000-8000-000000000001',
 '75000000-0000-4000-8000-000000000011'),
('75000000-0000-4000-8000-000000000002',
 '75000000-0000-4000-8000-000000000011'),
('75000000-0000-4000-8000-000000000003',
 '75000000-0000-4000-8000-000000000011');

INSERT INTO public.colaboradores(
  id,empresa_id,filial_id,matricula,nome,
  participa_programa,categoria_id,categorizacao_status
) VALUES
('75000000-0000-4000-8000-000000000021',
 '75000000-0000-4000-8000-000000000010',
 '75000000-0000-4000-8000-000000000011',
 'M75A','Pessoa A',true,2,'manual'),
('75000000-0000-4000-8000-000000000022',
 '75000000-0000-4000-8000-000000000010',
 '75000000-0000-4000-8000-000000000011',
 'M75B','Pessoa B',true,1,'manual'),
('75000000-0000-4000-8000-000000000023',
 '75000000-0000-4000-8000-000000000010',
 '75000000-0000-4000-8000-000000000011',
 'M75C','Pessoa C',true,1,'manual'),
('75000000-0000-4000-8000-000000000024',
 '75000000-0000-4000-8000-000000000010',
 '75000000-0000-4000-8000-000000000012',
 'M75D','Pessoa D',true,1,'manual'),
('75000000-0000-4000-8000-000000000025',
 '75000000-0000-4000-8000-000000000010',
 '75000000-0000-4000-8000-000000000011',
 'M75E','Pessoa sem historico',true,1,'manual');

INSERT INTO public.historico_categorias(
  colaborador_id,categoria_id,origem,
  competencia_inicio,competencia_fim
) VALUES
('75000000-0000-4000-8000-000000000021',
 1,'manual','2027-01-01','2027-01-31'),
('75000000-0000-4000-8000-000000000021',
 2,'manual','2027-02-01',NULL),
('75000000-0000-4000-8000-000000000022',
 1,'manual','2027-01-01',NULL),
('75000000-0000-4000-8000-000000000023',
 1,'manual','2027-01-01',NULL),
('75000000-0000-4000-8000-000000000024',
 1,'manual','2027-01-01',NULL);

-- Nota ja existente nao pode ser sobrescrita.
INSERT INTO public.notas_mensais(
  id,colaborador_id,competencia,estrela,nota,origem
) VALUES
('75000000-0000-4000-8000-000000000030',
 '75000000-0000-4000-8000-000000000022',
 '2027-01-01','produtividade',65,'planilha');

-- Permissao concedida SOMENTE nesta transacao,
-- revertida automaticamente pelo ROLLBACK.
GRANT EXECUTE ON FUNCTION
public.confirmar_importacao_notas_pilares(
  text,jsonb,text,text
) TO authenticated;

SET LOCAL ROLE authenticated;

SELECT set_config(
 'request.jwt.claim.sub',
 '75000000-0000-4000-8000-000000000001',
 true
);

DO $$
DECLARE
  v_pessoa_a uuid :=
    '75000000-0000-4000-8000-000000000021';
  v_pessoa_b uuid :=
    '75000000-0000-4000-8000-000000000022';
  v_pessoa_c uuid :=
    '75000000-0000-4000-8000-000000000023';
  v_pessoa_d uuid :=
    '75000000-0000-4000-8000-000000000024';
  v_pessoa_sem_historico uuid :=
    '75000000-0000-4000-8000-000000000025';
  v_filial_a uuid :=
    '75000000-0000-4000-8000-000000000011';
  v_filial_b uuid :=
    '75000000-0000-4000-8000-000000000012';
  v_tipo text;
  v_fonte text;
  v_registro jsonb;
  v_resultado jsonb;
BEGIN
  -- Confirmacao positiva dos quatro pilares.
  FOREACH v_tipo IN ARRAY ARRAY[
    'produtividade','dirigibilidade',
    'jornada','treinamentos'
  ] LOOP
    v_fonte := CASE
      WHEN v_tipo = 'dirigibilidade'
      THEN 'gobrax'
      ELSE NULL
    END;

    v_registro := jsonb_build_object(
      'linha',3,
      'colaboradorId',v_pessoa_a,
      'filialId',v_filial_a,
      'competencia','2027-01-01',
      'segmento','Florestal',
      'nota',85.29,
      'fonteDirigibilidade',v_fonte
    );

    v_resultado :=
      public.confirmar_importacao_notas_pilares(
        v_tipo,
        jsonb_build_array(v_registro),
        v_tipo || '.xlsx',
        repeat(
          CASE v_tipo
            WHEN 'produtividade' THEN 'a'
            WHEN 'dirigibilidade' THEN 'b'
            WHEN 'jornada' THEN 'c'
            ELSE 'd'
          END,64
        )
      );

    IF (v_resultado->>'inseridos')::integer <> 1
       OR (v_resultado->>'gravacaoExecutada')::boolean
          IS NOT TRUE
    THEN
      RAISE EXCEPTION 'Confirmacao positiva falhou: %',
        v_tipo;
    END IF;
  END LOOP;

  -- Mesmo arquivo novamente deve falhar.
  BEGIN
    PERFORM public.confirmar_importacao_notas_pilares(
      'produtividade',
      jsonb_build_array(v_registro),
      'repetido.xlsx',
      repeat('a',64)
    );
    RAISE EXCEPTION 'Arquivo repetido aceito';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- Nota existente, mesmo com valor igual.
  BEGIN
    PERFORM public.confirmar_importacao_notas_pilares(
      'produtividade',
      jsonb_build_array(jsonb_build_object(
        'linha',3,'colaboradorId',v_pessoa_b,
        'filialId',v_filial_a,
        'competencia','2027-01-01',
        'segmento','Florestal','nota',65,
        'fonteDirigibilidade',NULL
      )),
      'existente.xlsx',repeat('e',64)
    );
    RAISE EXCEPTION 'Nota existente sobrescrita';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- A filial B esta fora do escopo do importador.
  BEGIN
    PERFORM public.confirmar_importacao_notas_pilares(
      'jornada',
      jsonb_build_array(jsonb_build_object(
        'linha',3,'colaboradorId',v_pessoa_d,
        'filialId',v_filial_b,
        'competencia','2027-01-01',
        'segmento','Florestal','nota',80,
        'fonteDirigibilidade',NULL
      )),
      'filial-b.xlsx',repeat('f',64)
    );
    RAISE EXCEPTION 'Filial B aceita indevidamente';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Historico ausente.
  BEGIN
    PERFORM public.confirmar_importacao_notas_pilares(
      'jornada',
      jsonb_build_array(jsonb_build_object(
        'linha',3,'colaboradorId',v_pessoa_sem_historico,
        'filialId',v_filial_a,
        'competencia','2027-01-01',
        'segmento','Florestal','nota',80,
        'fonteDirigibilidade',NULL
      )),
      'sem-historico.xlsx',repeat('b',64)
    );
    RAISE EXCEPTION 'Historico ausente aceito';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- Categoria historica divergente.
  BEGIN
    PERFORM public.confirmar_importacao_notas_pilares(
      'jornada',
      jsonb_build_array(jsonb_build_object(
        'linha',3,'colaboradorId',v_pessoa_b,
        'filialId',v_filial_a,
        'competencia','2027-01-01',
        'segmento','Sucro','nota',80,
        'fonteDirigibilidade',NULL
      )),
      'categoria-errada.xlsx',repeat('c',64)
    );
    RAISE EXCEPTION 'Categoria divergente aceita';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- Lote com uma nota nova e outra existente:
  -- a falha da segunda deve reverter a primeira.
  BEGIN
    PERFORM public.confirmar_importacao_notas_pilares(
      'produtividade',
      jsonb_build_array(
        jsonb_build_object(
          'linha',3,'colaboradorId',v_pessoa_c,
          'filialId',v_filial_a,
          'competencia','2027-01-01',
          'segmento','Florestal','nota',88,
          'fonteDirigibilidade',NULL
        ),
        jsonb_build_object(
          'linha',4,'colaboradorId',v_pessoa_b,
          'filialId',v_filial_a,
          'competencia','2027-01-01',
          'segmento','Florestal','nota',65,
          'fonteDirigibilidade',NULL
        )
      ),
      'lote-rollback.xlsx',repeat('d',64)
    );
    RAISE EXCEPTION 'Lote conflitante foi aceito';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  IF EXISTS (
    SELECT 1 FROM public.notas_mensais
    WHERE colaborador_id = v_pessoa_c
      AND competencia = '2027-01-01'
      AND estrela = 'produtividade'
  ) THEN
    RAISE EXCEPTION 'Rollback parcial do lote falhou';
  END IF;
END $$;

-- Usuarios sem permissao, inativos e identidade ausente.
SELECT set_config(
 'request.jwt.claim.sub',
 '75000000-0000-4000-8000-000000000002',true
);

DO $$
BEGIN
  BEGIN
    PERFORM public.confirmar_importacao_notas_pilares(
      'produtividade','[]'::jsonb,
      'negada.xlsx',repeat('x',64)
    );
    RAISE EXCEPTION 'Usuario sem permissao aceito';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

SELECT set_config(
 'request.jwt.claim.sub',
 '75000000-0000-4000-8000-000000000003',true
);

DO $$
BEGIN
  BEGIN
    PERFORM public.confirmar_importacao_notas_pilares(
      'produtividade','[]'::jsonb,
      'inativo.xlsx',repeat('i',64)
    );
    RAISE EXCEPTION 'Usuario inativo aceito';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

SELECT set_config('request.jwt.claim.sub','',true);

DO $$
BEGIN
  BEGIN
    PERFORM public.confirmar_importacao_notas_pilares(
      'produtividade','[]'::jsonb,
      'sem-sessao.xlsx',repeat('s',64)
    );
    RAISE EXCEPTION 'Sessao ausente aceita';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

RESET ROLE;

DO $$
DECLARE
  v_pessoa_a uuid :=
    '75000000-0000-4000-8000-000000000021';
  v_pessoa_b uuid :=
    '75000000-0000-4000-8000-000000000022';
  v_pessoa_c uuid :=
    '75000000-0000-4000-8000-000000000023';
BEGIN
  IF (
    SELECT count(*)
    FROM public.notas_mensais
    WHERE colaborador_id = v_pessoa_a
      AND competencia = '2027-01-01'
  ) <> 4 THEN
    RAISE EXCEPTION 'Quatro pilares nao foram gravados';
  END IF;

  IF (
    SELECT count(*)
    FROM public.notas_mensais
    WHERE colaborador_id = v_pessoa_b
      AND competencia = '2027-01-01'
      AND estrela = 'produtividade'
      AND nota = 65
  ) <> 1 THEN
    RAISE EXCEPTION 'Nota preexistente foi alterada';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.notas_mensais
    WHERE colaborador_id = v_pessoa_c
      AND estrela = 'produtividade'
  ) THEN
    RAISE EXCEPTION 'Lote invalido deixou notas gravadas';
  END IF;

  IF (
    SELECT count(*)
    FROM public.importacoes
    WHERE criado_por =
      '75000000-0000-4000-8000-000000000001'
      AND estado = 'confirmada'
  ) <> 4 THEN
    RAISE EXCEPTION 'Historico de importacoes incorreto';
  END IF;

  IF (
    SELECT count(*)
    FROM public.auditoria
    WHERE usuario_id =
      '75000000-0000-4000-8000-000000000001'
      AND acao = 'importacao_nota_inclusao'
  ) <> 4 THEN
    RAISE EXCEPTION 'Auditoria das quatro notas incorreta';
  END IF;
END $$;

ROLLBACK;
