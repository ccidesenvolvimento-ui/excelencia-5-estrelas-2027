BEGIN;

DO $$
BEGIN
  IF current_database() <> 'excelencia5_piloto'
     OR current_user <> 'postgres'
  THEN
    RAISE EXCEPTION 'Laboratorio incorreto';
  END IF;
END $$;

CREATE ROLE excelencia_notas_leitor_piloto
  NOLOGIN NOINHERIT NOSUPERUSER
  NOCREATEDB NOCREATEROLE
  NOREPLICATION NOBYPASSRLS;

GRANT USAGE ON SCHEMA public, auth
TO excelencia_notas_leitor_piloto;

GRANT EXECUTE ON FUNCTION
  auth.uid(),
  public.usuario_ativo(),
  public.pode_ler_filial(uuid),
  public.pode_ler_colaborador(uuid),
  public.pode_importar_tipo(text)
TO excelencia_notas_leitor_piloto;

GRANT SELECT ON
  public.perfis,
  public.permissoes_usuario,
  public.filiais_usuario,
  public.empresas,
  public.filiais,
  public.colaboradores,
  public.categorias,
  public.historico_categorias,
  public.notas_mensais,
  public.ajustes_notas
TO excelencia_notas_leitor_piloto;

-- Preservar as politicas existentes.
-- Acrescentar o leitor apenas as politicas SELECT.

ALTER POLICY perfil_proprio_ativo
ON public.perfis
TO authenticated, excelencia_notas_leitor_piloto;

ALTER POLICY permissoes_proprias_ativas
ON public.permissoes_usuario
TO authenticated, excelencia_notas_leitor_piloto;

ALTER POLICY filiais_proprias_ativas
ON public.filiais_usuario
TO authenticated, excelencia_notas_leitor_piloto;

ALTER POLICY empresas_por_filial_autorizada
ON public.empresas
TO authenticated, excelencia_notas_leitor_piloto;

ALTER POLICY filiais_autorizadas
ON public.filiais
TO authenticated, excelencia_notas_leitor_piloto;

ALTER POLICY colaboradores_por_filial
ON public.colaboradores
TO authenticated, excelencia_notas_leitor_piloto;

ALTER POLICY categorias_leitura_autenticada
ON public.categorias
TO authenticated, excelencia_notas_leitor_piloto;

ALTER POLICY historico_por_colaborador_autorizado
ON public.historico_categorias
TO authenticated, excelencia_notas_leitor_piloto;

ALTER POLICY notas_por_colaborador_autorizado
ON public.notas_mensais
TO authenticated, excelencia_notas_leitor_piloto;

ALTER POLICY ajustes_notas_leitura_autorizada
ON public.ajustes_notas
TO authenticated, excelencia_notas_leitor_piloto;


DO $$
DECLARE
  v_tabela record;
  v_papel text := 'excelencia_notas_leitor_piloto';
BEGIN

  FOR v_tabela IN
    SELECT c.oid, c.relname
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n
      ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p', 'v')
  LOOP

    IF has_table_privilege(
      v_papel,
      v_tabela.oid,
      'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES'
    ) OR has_any_column_privilege(
      v_papel,
      v_tabela.oid,
      'INSERT,UPDATE,REFERENCES'
    ) THEN
      RAISE EXCEPTION
        'Privilegio indevido: %', v_tabela.relname;
    END IF;

  END LOOP;

  IF pg_has_role(
    v_papel,
    'excelencia_notas_preparador_piloto',
    'MEMBER'
  ) OR pg_has_role(
    v_papel,
    'excelencia_notas_confirmador_piloto',
    'MEMBER'
  ) OR pg_has_role(
    v_papel,
    'authenticated',
    'MEMBER'
  ) THEN
    RAISE EXCEPTION 'Acumulo indevido de papeis';
  END IF;

  RAISE NOTICE
    'APROVADO: leitor sem privilegios diretos de escrita';

END $$;

SAVEPOINT testes;

SET LOCAL ROLE excelencia_notas_leitor_piloto;

DO $$
BEGIN

  PERFORM pg_catalog.set_config(
    'request.jwt.claim.sub', '', true
  );

  IF EXISTS (SELECT 1 FROM public.colaboradores)
     OR EXISTS (SELECT 1 FROM public.notas_mensais)
     OR EXISTS (SELECT 1 FROM public.perfis)
  THEN
    RAISE EXCEPTION 'Leitura sem identidade permitida';
  END IF;

  RAISE NOTICE
    'APROVADO: dados operacionais sem identidade bloqueados';

  PERFORM pg_catalog.set_config(
    'request.jwt.claim.sub',
    '85000000-0000-4000-8000-000000000001',
    true
  );

  IF (SELECT count(*) FROM public.perfis) <> 1
     OR (SELECT count(*) FROM public.filiais) <> 1
     OR (SELECT count(*) FROM public.colaboradores) <> 2
     OR (SELECT count(*) FROM public.categorias) <> 8
     OR (SELECT count(*) FROM public.notas_mensais) <> 2
  THEN
    RAISE EXCEPTION 'Escopo de leitura inconsistente';
  END IF;

  RAISE NOTICE
    'APROVADO: leitura dos catalogos autorizados';

  IF public.pode_importar_tipo('produtividade')
       IS DISTINCT FROM true
     OR public.pode_importar_tipo('dirigibilidade')
       IS DISTINCT FROM false
  THEN
    RAISE EXCEPTION 'Permissao por pilar inconsistente';
  END IF;

  RAISE NOTICE
    'APROVADO: consulta de permissao por pilar';

  IF NOT EXISTS (
    SELECT 1 FROM public.notas_mensais
    WHERE colaborador_id =
      '85000000-0000-4000-8000-000000000021'
      AND nota = 88
  ) THEN
    RAISE EXCEPTION 'Nota importada nao localizada';
  END IF;

  RAISE NOTICE
    'APROVADO: nota importada visivel no mesmo banco';

  BEGIN

    UPDATE public.notas_mensais
    SET nota = 99
    WHERE nota = 88;

    RAISE EXCEPTION 'Leitor conseguiu atualizar nota';

  EXCEPTION WHEN insufficient_privilege THEN

    RAISE NOTICE 'APROVADO: atualizacao bloqueada';

  END;

  BEGIN

    PERFORM 1 FROM public.preparacoes_notas;

    RAISE EXCEPTION 'Leitura de preparacoes permitida';

  EXCEPTION WHEN insufficient_privilege THEN

    RAISE NOTICE 'APROVADO: preparacoes protegidas';

  END;

  BEGIN

    PERFORM 1 FROM public.auditoria;

    RAISE EXCEPTION 'Leitura de auditoria permitida';

  EXCEPTION WHEN insufficient_privilege THEN

    RAISE NOTICE 'APROVADO: auditoria protegida';

  END;

  PERFORM pg_catalog.set_config(
    'request.jwt.claim.sub',
    '85000000-0000-4000-8000-000000000099',
    true
  );

  IF EXISTS (SELECT 1 FROM public.colaboradores)
     OR EXISTS (SELECT 1 FROM public.notas_mensais)
     OR EXISTS (SELECT 1 FROM public.perfis)
  THEN
    RAISE EXCEPTION 'Usuario inexistente obteve acesso';
  END IF;

  RAISE NOTICE
    'APROVADO: usuario inexistente bloqueado';

END $$;

RESET ROLE;

ROLLBACK TO SAVEPOINT testes;
RELEASE SAVEPOINT testes;

DO $$
BEGIN

  IF (SELECT count(*) FROM public.notas_mensais) <> 2
     OR (SELECT count(*) FROM public.importacoes) <> 1
     OR (SELECT count(*) FROM public.preparacoes_notas) <> 1
  THEN
    RAISE EXCEPTION 'Dados alterados';
  END IF;

  RAISE NOTICE 'APROVADO: registros preservados';

END $$;

COMMIT;
