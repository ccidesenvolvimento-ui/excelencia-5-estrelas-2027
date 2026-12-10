
DO $$
BEGIN

  IF current_database() <> 'excelencia5_piloto' THEN

    RAISE EXCEPTION 'Banco nao autorizado';

  END IF;

END;
$$;

GRANT USAGE ON SCHEMA
excelencia_seguranca_privado_piloto

TO

excelencia_notas_preparador_piloto,
excelencia_notas_confirmador_piloto;

GRANT EXECUTE ON FUNCTION
excelencia_seguranca_privado_piloto.registrar_preparacao(
  jsonb,
  jsonb
)

TO excelencia_notas_preparador_piloto;

GRANT EXECUTE ON FUNCTION
excelencia_seguranca_privado_piloto.confirmar_preparacao(
  text,
  jsonb,
  jsonb,
  boolean
)

TO excelencia_notas_confirmador_piloto;

GRANT EXECUTE ON FUNCTION
excelencia_seguranca_privado_piloto.conciliar_preparacao(
  text
)

TO excelencia_notas_confirmador_piloto;

-- A funcao interna de fechamento permanece
-- inacessivel aos papeis da aplicacao.

DO $$
DECLARE

  papel record;

  funcao record;

  esperado boolean;

  tabela record;

BEGIN

  FOR papel IN

    SELECT oid, rolname

    FROM pg_roles

    WHERE NOT rolsuper

      AND rolname NOT IN (

        'pg_read_all_data',
        'pg_write_all_data'

      )

  LOOP

    FOR funcao IN

      SELECT p.oid, p.proname

      FROM pg_proc p

      JOIN pg_namespace n
        ON n.oid = p.pronamespace

      WHERE n.nspname =
        'excelencia_seguranca_privado_piloto'

    LOOP

      esperado :=

        (

          papel.rolname =
            'excelencia_notas_preparador_piloto'

          AND funcao.proname =
            'registrar_preparacao'

        )

        OR

        (

          papel.rolname =
            'excelencia_notas_confirmador_piloto'

          AND funcao.proname IN (

            'confirmar_preparacao',

            'conciliar_preparacao'

          )

        );

      IF has_function_privilege(

        papel.oid,

        funcao.oid,

        'EXECUTE'

      ) IS DISTINCT FROM esperado

      THEN

        RAISE EXCEPTION

          'Permissao inesperada: % / %',

          papel.rolname,

          funcao.proname;

      END IF;

    END LOOP;

    FOR tabela IN

      SELECT c.oid, c.relname

      FROM pg_class c

      JOIN pg_namespace n
        ON n.oid = c.relnamespace

      WHERE n.nspname =
        'excelencia_seguranca_privado_piloto'

        AND c.relkind = 'r'

    LOOP

      IF has_table_privilege(
        papel.oid, tabela.oid, 'SELECT'
      )

      OR has_table_privilege(
        papel.oid, tabela.oid, 'INSERT'
      )

      OR has_table_privilege(
        papel.oid, tabela.oid, 'UPDATE'
      )

      OR has_table_privilege(
        papel.oid, tabela.oid, 'DELETE'
      )

      OR has_table_privilege(
        papel.oid, tabela.oid, 'TRUNCATE'
      )

      THEN

        RAISE EXCEPTION

          'Acesso direto inesperado: % / %',

          papel.rolname,

          tabela.relname;

      END IF;

    END LOOP;

  END LOOP;


  -- Papeis predefinidos do PostgreSQL possuem
  -- privilegios nativos. Nenhum papel da aplicacao
  -- pode possuir associacao a esses papeis.

  IF EXISTS (

    SELECT 1

    FROM pg_roles r

    WHERE (

      r.rolname LIKE 'excelencia_%'

      OR r.rolname IN (
        'anon',
        'authenticated',
        'authenticator',
        'service_role'
      )

    )

    AND (

      pg_has_role(
        r.oid,
        'pg_read_all_data',
        'MEMBER'
      )

      OR pg_has_role(
        r.oid,
        'pg_write_all_data',
        'MEMBER'
      )

    )

  ) THEN

    RAISE EXCEPTION
      'Papel da aplicacao possui acesso global';

  END IF;

  -- As funcoes privadas continuam proibidas
  -- inclusive para os papeis globais nativos.

  IF EXISTS (

    SELECT 1

    FROM pg_proc p

    JOIN pg_namespace n
      ON n.oid = p.pronamespace

    WHERE n.nspname =
      'excelencia_seguranca_privado_piloto'

    AND (

      has_function_privilege(
        'pg_read_all_data',
        p.oid,
        'EXECUTE'
      )

      OR has_function_privilege(
        'pg_write_all_data',
        p.oid,
        'EXECUTE'
      )

    )

  ) THEN

    RAISE EXCEPTION
      'Papel global possui EXECUTE indevido';

  END IF;

  RAISE NOTICE
    'APROVADO: aplicacao sem associacao a papeis globais';

  IF (

    SELECT count(*)

    FROM pg_class c

    JOIN pg_namespace n
      ON n.oid = c.relnamespace

    WHERE n.nspname =
      'excelencia_seguranca_privado_piloto'

      AND c.relkind = 'r'

      AND c.relrowsecurity IS TRUE

  ) <> 3 THEN

    RAISE EXCEPTION 'RLS inconsistente';

  END IF;

  RAISE NOTICE
    'APROVADO: privilegios exclusivos conferidos';

  RAISE NOTICE
    'APROVADO: nenhuma gravacao direta autorizada';

  RAISE NOTICE
    'APROVADO: funcao interna permanece protegida';

END;
$$;
