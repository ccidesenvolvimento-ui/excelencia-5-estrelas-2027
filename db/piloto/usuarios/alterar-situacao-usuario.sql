BEGIN;

DO $$
BEGIN

  IF current_database() <> 'excelencia5_piloto' THEN
    RAISE EXCEPTION 'Banco nao autorizado';
  END IF;

END;
$$;

-- Registro permanente de exclusao logica.
-- O perfil original e as referencias historicas
-- permanecem preservados.

CREATE TABLE
  excelencia_usuarios_privado_piloto.exclusoes (
    usuario_id uuid PRIMARY KEY
      REFERENCES public.perfis(usuario_id)
      ON DELETE RESTRICT,

    excluido_por uuid NOT NULL
      REFERENCES public.perfis(usuario_id)
      ON DELETE RESTRICT,

    excluido_em timestamptz NOT NULL
      DEFAULT clock_timestamp(),

    motivo text NOT NULL
      CHECK (
        char_length(btrim(motivo))
        BETWEEN 5 AND 500
      ),

    CHECK (usuario_id <> excluido_por)
  );

ALTER TABLE
  excelencia_usuarios_privado_piloto.exclusoes
ENABLE ROW LEVEL SECURITY;

ALTER TABLE
  excelencia_usuarios_privado_piloto.exclusoes
FORCE ROW LEVEL SECURITY;

ALTER TABLE
  excelencia_usuarios_privado_piloto.exclusoes
OWNER TO excelencia_usuarios_owner_piloto;

REVOKE ALL ON TABLE
  excelencia_usuarios_privado_piloto.exclusoes
FROM PUBLIC, anon, authenticated,
  excelencia_usuarios_gateway_piloto,
  excelencia_usuarios_login_piloto;

CREATE POLICY exclusoes_owner_leitura
ON excelencia_usuarios_privado_piloto.exclusoes
FOR SELECT
TO excelencia_usuarios_owner_piloto
USING (true);

CREATE POLICY exclusoes_owner_registro
ON excelencia_usuarios_privado_piloto.exclusoes
FOR INSERT
TO excelencia_usuarios_owner_piloto
WITH CHECK (
  usuario_id <> excluido_por
);

-- Impede modificacao ou remocao direta dos
-- registros de exclusao pela rotina administrativa.

CREATE POLICY exclusoes_owner_sem_update
ON excelencia_usuarios_privado_piloto.exclusoes
AS RESTRICTIVE
FOR UPDATE
TO excelencia_usuarios_owner_piloto
USING (false)
WITH CHECK (false);

CREATE POLICY exclusoes_owner_sem_delete
ON excelencia_usuarios_privado_piloto.exclusoes
AS RESTRICTIVE
FOR DELETE
TO excelencia_usuarios_owner_piloto
USING (false);

GRANT UPDATE (ativo)
ON public.perfis
TO excelencia_usuarios_owner_piloto;

-- A politica de UPDATE criada na etapa de edicao
-- permite apenas perfis nao administrativos.

CREATE FUNCTION
  excelencia_usuarios_privado_piloto
    .alterar_situacao_usuario(
      p_usuario uuid,
      p_acao text,
      p_situacao_esperada text,
      p_motivo text
    )
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE

  v_admin uuid;
  v_perfil public.perfis%ROWTYPE;

  v_situacao text;
  v_nova_situacao text;

  v_antes jsonb;
  v_depois jsonb;

  v_permissoes text[];

  v_delegaveis CONSTANT text[] := ARRAY[
    'Visão geral:Visualizar',
    'Ranking e relatórios:Visualizar',
    'Ranking e relatórios:Exportar',
    'Pendências:Visualizar',
    'Pendências:Exportar',
    'Importações:Visualizar',
    'Importações:Importar',
    'importar:acidentes',
    'importar:advertencias',
    'importar:produtividade',
    'importar:dirigibilidade',
    'importar:jornada',
    'importar:treinamentos'
  ];

BEGIN

  IF current_database() <> 'excelencia5_piloto' THEN
    RAISE EXCEPTION 'Banco nao autorizado'
      USING ERRCODE = '42501';
  END IF;

  -- Mesmo bloqueio utilizado pela funcao de edicao.

  PERFORM pg_advisory_xact_lock(2027,151131);

  v_admin :=
    excelencia_usuarios_privado_piloto.validar_gestor();

  IF p_usuario IS NULL
     OR p_usuario = v_admin
  THEN

    RAISE EXCEPTION 'Usuario nao autorizado'
      USING ERRCODE = '42501';

  END IF;

  IF p_acao IS NULL
     OR p_acao NOT IN (
       'desativar',
       'reativar',
       'excluir'
     )
     OR p_situacao_esperada IS NULL
     OR p_situacao_esperada NOT IN (
       'ativo',
       'inativo',
       'excluido'
     )
     OR p_motivo IS NULL
     OR char_length(btrim(p_motivo))
        NOT BETWEEN 5 AND 500
     OR p_motivo ~ '[[:cntrl:]]'
  THEN

    RAISE EXCEPTION 'Dados de operacao invalidos'
      USING ERRCODE = '22023';

  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM excelencia_identidades_privado_piloto.vinculos v
    WHERE v.usuario_operacional_id = v_admin
      AND v.emissor =
        'excelencia-auth-piloto-20261204'
      AND v.ativo IS TRUE
  ) THEN

    RAISE EXCEPTION 'Identidade administrativa invalida'
      USING ERRCODE = '42501';

  END IF;

  SELECT *
  INTO v_perfil
  FROM public.perfis
  WHERE usuario_id = p_usuario
    AND administrador IS FALSE
  FOR UPDATE;

  IF NOT FOUND THEN

    RAISE EXCEPTION 'Usuario indisponivel'
      USING ERRCODE = '42501';

  END IF;

  -- Protecao do escopo atual do usuario.

  IF NOT EXISTS (
    SELECT 1
    FROM public.filiais_usuario
    WHERE usuario_id = p_usuario
  ) OR EXISTS (
    SELECT 1
    FROM public.filiais_usuario fu
    WHERE fu.usuario_id = p_usuario
      AND NOT EXISTS (
        SELECT 1
        FROM public.filiais_usuario fa
        JOIN public.filiais f
          ON f.id = fa.filial_id
        WHERE fa.usuario_id = v_admin
          AND fa.filial_id = fu.filial_id
          AND f.ativa IS TRUE
      )
  ) THEN

    RAISE EXCEPTION 'Escopo nao autorizado'
      USING ERRCODE = '42501';

  END IF;

  SELECT coalesce(
    array_agg(permissao ORDER BY permissao),
    ARRAY[]::text[]
  )
  INTO v_permissoes
  FROM public.permissoes_usuario
  WHERE usuario_id = p_usuario;

  IF EXISTS (
    SELECT 1
    FROM unnest(v_permissoes) AS p
    WHERE NOT (p = ANY(v_delegaveis))
       OR NOT EXISTS (
         SELECT 1
         FROM public.permissoes_usuario pa
         WHERE pa.usuario_id = v_admin
           AND pa.permissao = p
       )
  ) THEN

    RAISE EXCEPTION 'Privilegios nao autorizados'
      USING ERRCODE = '42501';

  END IF;

  -- Identificar a situacao efetiva.

  IF EXISTS (
    SELECT 1
    FROM excelencia_usuarios_privado_piloto.exclusoes
    WHERE usuario_id = p_usuario
  ) THEN

    IF v_perfil.ativo IS TRUE THEN

      RAISE EXCEPTION 'Estado de exclusao inconsistente'
        USING ERRCODE = '55000';

    END IF;

    v_situacao := 'excluido';

  ELSIF v_perfil.ativo IS TRUE THEN

    v_situacao := 'ativo';

  ELSE

    v_situacao := 'inativo';

  END IF;

  IF v_situacao <> p_situacao_esperada THEN

    RAISE EXCEPTION 'Situacao alterada anteriormente'
      USING ERRCODE = '40001';

  END IF;

  IF v_situacao = 'excluido' THEN

    RAISE EXCEPTION 'Usuario excluido logicamente'
      USING ERRCODE = '42501';

  END IF;

  CASE p_acao

    WHEN 'desativar' THEN

      IF v_situacao <> 'ativo' THEN
        RAISE EXCEPTION 'Transicao de estado invalida'
          USING ERRCODE = '22023';
      END IF;

      v_nova_situacao := 'inativo';

    WHEN 'reativar' THEN

      IF v_situacao <> 'inativo' THEN
        RAISE EXCEPTION 'Transicao de estado invalida'
          USING ERRCODE = '22023';
      END IF;

      IF NOT EXISTS (
        SELECT 1
        FROM excelencia_identidades_privado_piloto.vinculos
        WHERE usuario_operacional_id = p_usuario
          AND emissor =
            'excelencia-auth-piloto-20261204'
          AND ativo IS TRUE
      ) THEN

        RAISE EXCEPTION 'Identidade indisponivel'
          USING ERRCODE = '42501';

      END IF;

      IF NOT EXISTS (
        SELECT 1
        FROM unnest(v_permissoes) AS p
        WHERE p LIKE '%:Visualizar'
      ) THEN

        RAISE EXCEPTION 'Usuario sem acesso valido'
          USING ERRCODE = '42501';

      END IF;

      IF EXISTS (
        SELECT 1
        FROM unnest(v_permissoes) AS p
        WHERE p LIKE 'importar:%'
      ) AND NOT (
        ARRAY[
          'Importações:Visualizar',
          'Importações:Importar'
        ] <@ v_permissoes
      ) THEN

        RAISE EXCEPTION 'Combinacao de acesso invalida'
          USING ERRCODE = '42501';

      END IF;

      IF (
        'Ranking e relatórios:Exportar' =
          ANY(v_permissoes)
        AND NOT (
          'Ranking e relatórios:Visualizar' =
            ANY(v_permissoes)
        )
      ) OR (
        'Pendências:Exportar' = ANY(v_permissoes)
        AND NOT (
          'Pendências:Visualizar' = ANY(v_permissoes)
        )
      ) OR (
        'Importações:Importar' = ANY(v_permissoes)
        AND NOT (
          'Importações:Visualizar' = ANY(v_permissoes)
        )
      ) THEN

        RAISE EXCEPTION 'Combinacao de acesso invalida'
          USING ERRCODE = '42501';

      END IF;

      v_nova_situacao := 'ativo';

    WHEN 'excluir' THEN

      v_nova_situacao := 'excluido';

  END CASE;

  v_antes := jsonb_build_object(
    'situacao', v_situacao,
    'ativo', v_perfil.ativo,
    'administrador', v_perfil.administrador
  );

  UPDATE public.perfis
  SET ativo = (v_nova_situacao = 'ativo')
  WHERE usuario_id = p_usuario
    AND administrador IS FALSE;

  IF NOT FOUND THEN

    RAISE EXCEPTION 'Alteracao nao confirmada'
      USING ERRCODE = '42501';

  END IF;

  IF v_nova_situacao = 'excluido' THEN

    INSERT INTO
      excelencia_usuarios_privado_piloto.exclusoes(
        usuario_id,
        excluido_por,
        motivo
      )
    VALUES (
      p_usuario,
      v_admin,
      btrim(p_motivo)
    );

  END IF;

  v_depois := jsonb_build_object(
    'situacao', v_nova_situacao,
    'ativo', v_nova_situacao = 'ativo',
    'administrador', false,
    'motivo', btrim(p_motivo)
  );

  INSERT INTO public.auditoria(
    tabela,
    registro_id,
    acao,
    usuario_id,
    antes,
    depois
  )
  VALUES (
    'perfis',
    p_usuario::text,
    p_acao || '_usuario',
    v_admin,
    v_antes,
    v_depois
  );

  RETURN jsonb_build_object(
    'usuarioId', p_usuario,
    'situacao', v_nova_situacao,
    'ativo', v_nova_situacao = 'ativo'
  );

END;
$$;

REVOKE ALL ON FUNCTION
  excelencia_usuarios_privado_piloto
    .alterar_situacao_usuario(
      uuid,text,text,text
    )
FROM PUBLIC, anon, authenticated,
  excelencia_usuarios_gateway_piloto,
  excelencia_usuarios_login_piloto;

ALTER FUNCTION
  excelencia_usuarios_privado_piloto
    .alterar_situacao_usuario(
      uuid,text,text,text
    )
OWNER TO excelencia_usuarios_owner_piloto;

-- Nenhum EXECUTE concedido ao gateway.
-- Liberacao condicionada a homologacao.

COMMIT;
