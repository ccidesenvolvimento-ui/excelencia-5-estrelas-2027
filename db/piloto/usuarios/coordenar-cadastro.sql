
CREATE FUNCTION
  excelencia_usuarios_privado_piloto.validar_gestor()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin uuid := auth.uid();
BEGIN

  IF current_database() <> 'excelencia5_piloto'
     OR v_admin IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM public.perfis p
       WHERE p.usuario_id = v_admin
         AND p.administrador
         AND p.ativo
     )
     OR (
       SELECT count(DISTINCT permissao)
       FROM public.permissoes_usuario
       WHERE usuario_id = v_admin
         AND permissao IN (
           'Configurações:Visualizar',
           'Configurações:Editar'
         )
     ) <> 2
  THEN
    RAISE EXCEPTION 'Administracao nao autorizada'
      USING ERRCODE = '42501';
  END IF;

  RETURN v_admin;

END;
$$;

CREATE FUNCTION
  excelencia_usuarios_privado_piloto.reservar_cadastro(
    p_id uuid,
    p_usuario uuid,
    p_email text,
    p_nome text,
    p_filiais uuid[],
    p_permissoes text[]
  )
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin uuid :=
    excelencia_usuarios_privado_piloto.validar_gestor();

  v_filial uuid;
  v_permissao text;

BEGIN

  IF p_id IS NULL OR p_usuario IS NULL
     OR p_usuario = v_admin
     OR p_email IS NULL
     OR p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     OR char_length(p_email) > 254
     OR p_nome IS NULL
     OR char_length(btrim(p_nome)) NOT BETWEEN 3 AND 120
     OR coalesce(cardinality(p_filiais),0) NOT BETWEEN 1 AND 200
     OR coalesce(cardinality(p_permissoes),0) NOT BETWEEN 1 AND 13
  THEN
    RAISE EXCEPTION 'Cadastro invalido'
      USING ERRCODE = '22023';
  END IF;

  FOREACH v_filial IN ARRAY p_filiais LOOP

    IF NOT EXISTS (
      SELECT 1
      FROM public.filiais f
      JOIN public.filiais_usuario fu
        ON fu.filial_id = f.id
      WHERE f.id = v_filial
        AND f.ativa
        AND fu.usuario_id = v_admin
    ) THEN
      RAISE EXCEPTION 'Filial nao autorizada'
        USING ERRCODE = '42501';
    END IF;

  END LOOP;

  FOREACH v_permissao IN ARRAY p_permissoes LOOP

    IF v_permissao IS NULL
       OR v_permissao NOT IN (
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
       )
       OR NOT EXISTS (
         SELECT 1
         FROM public.permissoes_usuario
         WHERE usuario_id = v_admin
           AND permissao = v_permissao
       )
    THEN
      RAISE EXCEPTION 'Permissao nao autorizada'
        USING ERRCODE = '42501';
    END IF;

  END LOOP;

  IF NOT EXISTS (
    SELECT 1
    FROM unnest(p_permissoes) AS p
    WHERE p LIKE '%:Visualizar'
  ) OR (
    EXISTS (
      SELECT 1 FROM unnest(p_permissoes) AS p
      WHERE p LIKE 'importar:%'
    )
    AND NOT (
      ARRAY[
        'Importações:Visualizar',
        'Importações:Importar'
      ] <@ p_permissoes
    )
  ) THEN
    RAISE EXCEPTION 'Combinacao invalida de permissoes'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM auth.users WHERE id = p_usuario
  ) THEN
    RAISE EXCEPTION 'Identidade operacional existente'
      USING ERRCODE = '23505';
  END IF;

  INSERT INTO
    excelencia_usuarios_privado_piloto.solicitacoes(
      id, administrador_id, usuario_id,
      email, nome, filiais, permissoes, estado
    )
  VALUES (
    p_id, v_admin, p_usuario,
    lower(btrim(p_email)), btrim(p_nome),
    p_filiais, p_permissoes, 'auth_em_execucao'
  );

  RETURN p_id;

END;
$$;

CREATE FUNCTION
  excelencia_usuarios_privado_piloto.registrar_resultado_auth(
    p_id uuid,
    p_auth uuid,
    p_estado text
  )
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE

  v_admin uuid :=
    excelencia_usuarios_privado_piloto.validar_gestor();

BEGIN

  IF p_estado IS NULL
     OR p_estado NOT IN (
       'auth_criado',
       'conciliacao_necessaria',
       'recusado'
     )
     OR (
       p_estado = 'auth_criado'
       AND p_auth IS NULL
     )
     OR (
       p_estado = 'recusado'
       AND p_auth IS NOT NULL
     )
  THEN

    RAISE EXCEPTION 'Resultado invalido'
      USING ERRCODE = '22023';

  END IF;

  UPDATE
    excelencia_usuarios_privado_piloto.solicitacoes

  SET estado = p_estado,
      auth_usuario_id = p_auth,
      atualizado_em = now()

  WHERE id = p_id
    AND administrador_id = v_admin
    AND estado = 'auth_em_execucao';

  IF NOT FOUND THEN

    RAISE EXCEPTION 'Transicao nao autorizada'
      USING ERRCODE = '42501';

  END IF;

  RETURN p_estado;

END;
$$;

CREATE FUNCTION
  excelencia_usuarios_privado_piloto.concluir_cadastro(
    p_id uuid
  )
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE

  v_admin uuid :=
    excelencia_usuarios_privado_piloto.validar_gestor();

  v_solicitacao
    excelencia_usuarios_privado_piloto.solicitacoes%ROWTYPE;

  v_usuario uuid;

BEGIN

  SELECT *
  INTO v_solicitacao
  FROM excelencia_usuarios_privado_piloto.solicitacoes
  WHERE id = p_id
    AND administrador_id = v_admin
  FOR UPDATE;

  IF NOT FOUND
     OR v_solicitacao.estado <> 'auth_criado'
     OR v_solicitacao.auth_usuario_id IS NULL
  THEN

    RAISE EXCEPTION 'Conclusao nao autorizada'
      USING ERRCODE = '42501';

  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(v_solicitacao.permissoes) AS p
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.permissoes_usuario
      WHERE usuario_id = v_admin
        AND permissao = p
    )
  ) THEN

    RAISE EXCEPTION 'Permissao revogada'
      USING ERRCODE = '42501';

  END IF;

  v_usuario :=
    excelencia_usuarios_privado_piloto.criar_usuario(
      v_solicitacao.usuario_id,
      v_solicitacao.auth_usuario_id,
      v_solicitacao.nome,
      v_solicitacao.filiais,
      v_solicitacao.permissoes
    );

  UPDATE
    excelencia_usuarios_privado_piloto.solicitacoes
  SET estado = 'concluido',
      atualizado_em = now()
  WHERE id = p_id;

  RETURN v_usuario;

END;
$$;

REVOKE ALL ON FUNCTION
  excelencia_usuarios_privado_piloto.validar_gestor()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
  excelencia_usuarios_privado_piloto.reservar_cadastro(
    uuid,uuid,text,text,uuid[],text[]
  )
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
  excelencia_usuarios_privado_piloto.registrar_resultado_auth(
    uuid,uuid,text
  )
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
  excelencia_usuarios_privado_piloto.concluir_cadastro(uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  excelencia_usuarios_privado_piloto.reservar_cadastro(
    uuid,uuid,text,text,uuid[],text[]
  ),
  excelencia_usuarios_privado_piloto.registrar_resultado_auth(
    uuid,uuid,text
  ),
  excelencia_usuarios_privado_piloto.concluir_cadastro(uuid)
TO excelencia_usuarios_gateway_piloto;

REVOKE EXECUTE ON FUNCTION
  excelencia_usuarios_privado_piloto.criar_usuario(
    uuid,uuid,text,uuid[],text[]
  )
FROM excelencia_usuarios_gateway_piloto;
