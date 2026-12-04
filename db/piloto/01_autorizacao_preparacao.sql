BEGIN;

DO $$
BEGIN

  IF current_database() <> 'excelencia5_piloto'
     OR current_user <> 'postgres'
     OR current_setting('ssl') <> 'on'
  THEN
    RAISE EXCEPTION 'Laboratorio incorreto';
  END IF;

  IF EXISTS (SELECT 1 FROM auth.users)
     OR EXISTS (SELECT 1 FROM public.preparacoes_notas)
     OR EXISTS (SELECT 1 FROM public.notas_mensais)
  THEN
    RAISE EXCEPTION 'Dados inesperados no piloto';
  END IF;

END $$;

-- O executor precisa consultar a identidade
-- e a autorizacao do usuario.

GRANT USAGE ON SCHEMA auth
TO excelencia_preparador_executor_piloto;

GRANT EXECUTE ON FUNCTION auth.uid()
TO excelencia_preparador_executor_piloto;

GRANT EXECUTE ON FUNCTION
  public.pode_importar_tipo(text)
TO excelencia_preparador_executor_piloto;

-- Preservar os requisitos temporais existentes.
-- Acrescentar identidade e autorizacao por pilar.

ALTER POLICY preparacoes_registro_interno_piloto
ON public.preparacoes_notas
TO excelencia_preparador_executor_piloto
WITH CHECK (
  auth.uid() IS NOT NULL
  AND usuario_id = auth.uid()
  AND public.pode_importar_tipo(tipo) IS TRUE
  AND consumido_em IS NULL
  AND importacao_id IS NULL
  AND criado_em <= statement_timestamp()
  AND expira_em > statement_timestamp()
);

SAVEPOINT testes_autorizacao;

-- Identidades exclusivamente ficticias.

INSERT INTO auth.users(id) VALUES
('97000000-0000-4000-8000-000000000001'),
('97000000-0000-4000-8000-000000000002'),
('97000000-0000-4000-8000-000000000003'),
('97000000-0000-4000-8000-000000000004');

INSERT INTO public.perfis (
  usuario_id,
  nome,
  administrador,
  ativo
) VALUES
(
  '97000000-0000-4000-8000-000000000001',
  'Importador ficticio A',
  false,
  true
),
(
  '97000000-0000-4000-8000-000000000002',
  'Importador ficticio B',
  false,
  true
),
(
  '97000000-0000-4000-8000-000000000003',
  'Usuario sem permissao',
  false,
  true
),
(
  '97000000-0000-4000-8000-000000000004',
  'Usuario inativo',
  false,
  false
);

INSERT INTO public.permissoes_usuario (
  usuario_id,
  permissao
) VALUES
(
  '97000000-0000-4000-8000-000000000001',
  'importar:produtividade'
),
(
  '97000000-0000-4000-8000-000000000002',
  'importar:produtividade'
),
(
  '97000000-0000-4000-8000-000000000004',
  'importar:produtividade'
);

INSERT INTO public.empresas (
  id, codigo, nome
) VALUES (
  '97000000-0000-4000-8000-000000000010',
  'PILOTO970',
  'Empresa ficticia de teste'
);

INSERT INTO public.filiais (
  id, empresa_id, codigo, nome, ativa
) VALUES (
  '97000000-0000-4000-8000-000000000011',
  '97000000-0000-4000-8000-000000000010',
  '970',
  'Filial ficticia',
  true
);

INSERT INTO public.filiais_usuario (
  usuario_id, filial_id
)
SELECT
  id,
  '97000000-0000-4000-8000-000000000011'::uuid
FROM auth.users
WHERE id::text LIKE '97000000-%';

SET LOCAL ROLE excelencia_notas_preparador_piloto;

DO $$
DECLARE
  v_registro jsonb;

  v_usuario text :=
    '97000000-0000-4000-8000-000000000001';

  v_outro text :=
    '97000000-0000-4000-8000-000000000002';

  v_sem_permissao text :=
    '97000000-0000-4000-8000-000000000003';

  v_inativo text :=
    '97000000-0000-4000-8000-000000000004';

  v_resultado text;

BEGIN

  v_registro := jsonb_build_object(
    'identificador', repeat('a', 32),
    'usuario_id', v_usuario,
    'tipo', 'produtividade',
    'arquivo_nome', 'piloto-ficticio.xlsx',
    'sha256', repeat('b', 64),
    'resumo_registros', repeat('c', 64),
    'assinatura_vinculo', repeat('d', 64),
    'quantidade', 1,
    'criado_em', statement_timestamp() - interval '1 second',
    'expira_em', statement_timestamp() + interval '3 minutes'
  );

  -- 1. Sem identidade.

  PERFORM pg_catalog.set_config(
    'request.jwt.claim.sub', '', true
  );

  BEGIN

    PERFORM public.registrar_preparacao_notas_interna(
      v_registro
    );

    RAISE EXCEPTION
      'FALHA: preparacao sem identidade aceita';

  EXCEPTION WHEN insufficient_privilege THEN

    RAISE NOTICE
      'APROVADO: preparacao sem identidade bloqueada';

  END;

  -- 2. Identidade divergente.

  PERFORM pg_catalog.set_config(
    'request.jwt.claim.sub', v_outro, true
  );

  BEGIN

    PERFORM public.registrar_preparacao_notas_interna(
      v_registro
    );

    RAISE EXCEPTION
      'FALHA: identidade divergente aceita';

  EXCEPTION WHEN insufficient_privilege THEN

    RAISE NOTICE
      'APROVADO: identidade divergente bloqueada';

  END;

  -- 3. Usuario sem permissao.

  PERFORM pg_catalog.set_config(
    'request.jwt.claim.sub',
    v_sem_permissao,
    true
  );

  BEGIN

    PERFORM public.registrar_preparacao_notas_interna(
      v_registro || jsonb_build_object(
        'usuario_id', v_sem_permissao
      )
    );

    RAISE EXCEPTION
      'FALHA: usuario sem permissao aceito';

  EXCEPTION WHEN insufficient_privilege THEN

    RAISE NOTICE
      'APROVADO: usuario sem permissao bloqueado';

  END;

  -- 4. Usuario inativo.

  PERFORM pg_catalog.set_config(
    'request.jwt.claim.sub',
    v_inativo,
    true
  );

  BEGIN

    PERFORM public.registrar_preparacao_notas_interna(
      v_registro || jsonb_build_object(
        'usuario_id', v_inativo
      )
    );

    RAISE EXCEPTION
      'FALHA: usuario inativo aceito';

  EXCEPTION WHEN insufficient_privilege THEN

    RAISE NOTICE
      'APROVADO: usuario inativo bloqueado';

  END;

  -- 5. Pilar nao autorizado.

  PERFORM pg_catalog.set_config(
    'request.jwt.claim.sub', v_usuario, true
  );

  BEGIN

    PERFORM public.registrar_preparacao_notas_interna(
      v_registro || jsonb_build_object(
        'tipo', 'dirigibilidade'
      )
    );

    RAISE EXCEPTION
      'FALHA: pilar nao autorizado aceito';

  EXCEPTION WHEN insufficient_privilege THEN

    RAISE NOTICE
      'APROVADO: pilar nao autorizado bloqueado';

  END;

  -- 6. Preparacao expirada.

  BEGIN

    PERFORM public.registrar_preparacao_notas_interna(
      v_registro || jsonb_build_object(
        'criado_em',
          statement_timestamp() - interval '3 minutes',
        'expira_em',
          statement_timestamp() - interval '1 minute'
      )
    );

    RAISE EXCEPTION
      'FALHA: preparacao expirada aceita';

  EXCEPTION WHEN insufficient_privilege THEN

    RAISE NOTICE
      'APROVADO: preparacao expirada bloqueada';

  END;

  -- 7. Identidade e autorizacao validas.

  v_resultado :=
    public.registrar_preparacao_notas_interna(
      v_registro
    );

  IF v_resultado IS DISTINCT FROM repeat('a', 32)
  THEN
    RAISE EXCEPTION 'Registro valido inconsistente';
  END IF;

  RAISE NOTICE
    'APROVADO: preparacao autorizada registrada';

  -- 8. Identificador duplicado.

  BEGIN

    PERFORM public.registrar_preparacao_notas_interna(
      v_registro
    );

    RAISE EXCEPTION
      'FALHA: identificador duplicado aceito';

  EXCEPTION WHEN unique_violation THEN

    RAISE NOTICE
      'APROVADO: identificador duplicado bloqueado';

  END;

  -- 9. Tentativa de escrita direta.

  BEGIN

    INSERT INTO public.preparacoes_notas (
      identificador
    ) VALUES (
      repeat('f', 32)
    );

    RAISE EXCEPTION
      'FALHA: escrita direta permitida';

  EXCEPTION WHEN insufficient_privilege THEN

    RAISE NOTICE
      'APROVADO: escrita direta permanece bloqueada';

  END;

END $$;

RESET ROLE;

DO $$
BEGIN

  IF (
    SELECT count(*)
    FROM public.preparacoes_notas
  ) <> 1 THEN
    RAISE EXCEPTION
      'Quantidade de preparacoes inesperada';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.preparacoes_notas
    WHERE identificador = repeat('a', 32)
      AND usuario_id =
        '97000000-0000-4000-8000-000000000001'
      AND tipo = 'produtividade'
      AND consumido_em IS NULL
      AND importacao_id IS NULL
  ) THEN
    RAISE EXCEPTION
      'Preparacao autorizada inconsistente';
  END IF;

  IF EXISTS (SELECT 1 FROM public.notas_mensais)
     OR EXISTS (SELECT 1 FROM public.importacoes)
  THEN
    RAISE EXCEPTION 'Preparacao gerou notas indevidas';
  END IF;

  RAISE NOTICE
    'APROVADO: somente preparacao autorizada persistida';

END $$;

-- Reverter fixtures e testes.
-- Preservar apenas a politica e os grants anteriores.

ROLLBACK TO SAVEPOINT testes_autorizacao;

RELEASE SAVEPOINT testes_autorizacao;

DO $$
BEGIN

  IF EXISTS (SELECT 1 FROM auth.users)
     OR EXISTS (SELECT 1 FROM public.preparacoes_notas)
     OR EXISTS (SELECT 1 FROM public.notas_mensais)
     OR EXISTS (SELECT 1 FROM public.perfis)
     OR EXISTS (SELECT 1 FROM public.empresas)
     OR EXISTS (SELECT 1 FROM public.filiais)
     OR EXISTS (SELECT 1 FROM public.filiais_usuario)
     OR EXISTS (SELECT 1 FROM public.permissoes_usuario)
  THEN
    RAISE EXCEPTION 'Dados residuais';
  END IF;

  RAISE NOTICE
    'APROVADO: fixtures revertidas integralmente';

END $$;

COMMIT;
