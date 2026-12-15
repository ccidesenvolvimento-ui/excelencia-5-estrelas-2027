BEGIN;

SET LOCAL statement_timeout = '40s';
SET LOCAL lock_timeout = '5s';

CREATE TEMP TABLE resultados (
  teste text PRIMARY KEY,
  aprovado boolean NOT NULL
);

CREATE FUNCTION pg_temp.verificar(
  p_teste text,
  p_condicao boolean
)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN

  IF p_condicao IS NOT TRUE THEN
    RAISE EXCEPTION 'FALHA: %', p_teste;
  END IF;

  INSERT INTO resultados
  VALUES (p_teste, true);

  RAISE NOTICE 'APROVADO: %', p_teste;

END;
$$;

CREATE FUNCTION pg_temp.estado(
  p_usuario uuid
)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT jsonb_build_object(
    'perfil', to_jsonb(p),

    'exclusao', (
      SELECT to_jsonb(e)
      FROM excelencia_usuarios_privado_piloto.exclusoes e
      WHERE e.usuario_id = p_usuario
    ),

    'identidade', (
      SELECT to_jsonb(v)
      FROM excelencia_identidades_privado_piloto.vinculos v
      WHERE v.usuario_operacional_id = p_usuario
    ),

    'filiais', (
      SELECT jsonb_agg(filial_id ORDER BY filial_id)
      FROM public.filiais_usuario
      WHERE usuario_id = p_usuario
    ),

    'permissoes', (
      SELECT jsonb_agg(permissao ORDER BY permissao)
      FROM public.permissoes_usuario
      WHERE usuario_id = p_usuario
    )
  )
  FROM public.perfis p
  WHERE p.usuario_id = p_usuario;
$$;

CREATE FUNCTION pg_temp.resolver(
  p_usuario uuid
)
RETURNS uuid
LANGUAGE sql
AS $$
  SELECT
    excelencia_identidades_privado_piloto
      .resolver_identidade(
        'excelencia-auth-piloto-20261204',
        v.auth_usuario_id
      )
  FROM excelencia_identidades_privado_piloto.vinculos v
  WHERE v.usuario_operacional_id = p_usuario;
$$;

CREATE FUNCTION pg_temp.rejeitar(
  p_teste text,
  p_gestor uuid,
  p_usuario uuid,
  p_acao text,
  p_esperado text,
  p_motivo text,
  p_codigo text
)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE

  v_codigo text := '00000';
  v_antes jsonb;
  v_auditoria bigint;

BEGIN

  v_antes := pg_temp.estado(p_usuario);

  SELECT count(*)
  INTO v_auditoria
  FROM public.auditoria;

  PERFORM set_config(
    'request.jwt.claim.sub',
    coalesce(p_gestor::text, ''),
    true
  );

  BEGIN

    PERFORM
      excelencia_usuarios_privado_piloto
        .alterar_situacao_usuario(
          p_usuario,
          p_acao,
          p_esperado,
          p_motivo
        );

  EXCEPTION WHEN OTHERS THEN

    GET STACKED DIAGNOSTICS
      v_codigo = RETURNED_SQLSTATE;

  END;

  IF v_codigo <> p_codigo THEN

    RAISE EXCEPTION
      'Teste %: SQLSTATE esperado %, recebido %',
      p_teste, p_codigo, v_codigo;

  END IF;

  PERFORM pg_temp.verificar(
    p_teste,
    pg_temp.estado(p_usuario)
      IS NOT DISTINCT FROM v_antes
    AND (
      SELECT count(*) FROM public.auditoria
    ) = v_auditoria
  );

END;
$$;

DO $$
DECLARE

  gestor CONSTANT uuid :=
    '93000000-0000-4000-8000-000000000001';

  usuario CONSTANT uuid :=
    '93000000-0000-4000-8000-000000000002';

  externo CONSTANT uuid :=
    '93000000-0000-4000-8000-000000000003';

  administrador CONSTANT uuid :=
    '93000000-0000-4000-8000-000000000004';

  inativo CONSTANT uuid :=
    '93000000-0000-4000-8000-000000000005';

  sem_permissao CONSTANT uuid :=
    '93000000-0000-4000-8000-000000000006';

  especial CONSTANT uuid :=
    '93000000-0000-4000-8000-000000000007';

  motivo CONSTANT text :=
    'Homologacao de controle de acesso';

  funcao CONSTANT text :=
    'excelencia_usuarios_privado_piloto.alterar_situacao_usuario(uuid,text,text,text)';

  original jsonb;
  retorno jsonb;
  codigo text;

BEGIN

  PERFORM pg_temp.verificar(
    '01 - Sete perfis preservados',
    (SELECT count(*) FROM public.perfis) = 7
  );

  PERFORM pg_temp.verificar(
    '02 - Exclusoes inicialmente vazias',
    (
      SELECT count(*)
      FROM excelencia_usuarios_privado_piloto.exclusoes
    ) = 0
  );

  PERFORM pg_temp.verificar(
    '03 - RLS obrigatoria na tabela de exclusoes',
    EXISTS (
      SELECT 1
      FROM pg_class
      WHERE oid =
        'excelencia_usuarios_privado_piloto.exclusoes'::regclass
      AND relrowsecurity
      AND relforcerowsecurity
    )
  );

  PERFORM pg_temp.verificar(
    '04 - Gateway sem EXECUTE',
    NOT has_function_privilege(
      'excelencia_usuarios_gateway_piloto',
      funcao, 'EXECUTE'
    )
  );

  PERFORM pg_temp.verificar(
    '05 - Papeis publicos sem EXECUTE',
    NOT has_function_privilege(
      'anon', funcao, 'EXECUTE'
    )
    AND NOT has_function_privilege(
      'authenticated', funcao, 'EXECUTE'
    )
  );

  PERFORM pg_temp.verificar(
    '06 - Gateway sem acesso direto a exclusoes',
    NOT has_table_privilege(
      'excelencia_usuarios_gateway_piloto',
      'excelencia_usuarios_privado_piloto.exclusoes',
      'INSERT'
    )
    AND NOT has_table_privilege(
      'excelencia_usuarios_gateway_piloto',
      'excelencia_usuarios_privado_piloto.exclusoes',
      'DELETE'
    )
    AND NOT has_table_privilege(
      'excelencia_usuarios_gateway_piloto',
      'excelencia_usuarios_privado_piloto.exclusoes',
      'UPDATE'
    )
  );

  PERFORM pg_temp.verificar(
    '07 - Proprietario restrito da funcao',
    EXISTS (
      SELECT 1
      FROM pg_proc p
      JOIN pg_roles r ON r.oid = p.proowner
      WHERE p.oid = funcao::regprocedure
        AND p.prosecdef
        AND r.rolname =
          'excelencia_usuarios_owner_piloto'
        AND NOT r.rolsuper
        AND NOT r.rolbypassrls
        AND NOT r.rolcanlogin
    )
  );

  original := pg_temp.estado(usuario);

  PERFORM pg_temp.verificar(
    '08 - Identidade ativa resolvida',
    pg_temp.resolver(usuario) = usuario
  );

  PERFORM pg_temp.rejeitar(
    '09 - Sessao ausente',
    NULL, usuario,
    'desativar', 'ativo', motivo, '42501'
  );

  PERFORM pg_temp.rejeitar(
    '10 - Usuario comum nao administra',
    externo, usuario,
    'desativar', 'ativo', motivo, '42501'
  );

  PERFORM pg_temp.rejeitar(
    '11 - Gestor sem permissao',
    sem_permissao, usuario,
    'desativar', 'ativo', motivo, '42501'
  );

  PERFORM pg_temp.rejeitar(
    '12 - Autodesativacao bloqueada',
    gestor, gestor,
    'desativar', 'ativo', motivo, '42501'
  );

  PERFORM pg_temp.rejeitar(
    '13 - Autoexclusao bloqueada',
    gestor, gestor,
    'excluir', 'ativo', motivo, '42501'
  );

  PERFORM pg_temp.rejeitar(
    '14 - Outro administrador protegido',
    gestor, administrador,
    'excluir', 'ativo', motivo, '42501'
  );

  PERFORM pg_temp.rejeitar(
    '15 - Usuario fora do escopo',
    gestor, externo,
    'excluir', 'ativo', motivo, '42501'
  );

  PERFORM pg_temp.rejeitar(
    '16 - Privilegios especiais protegidos',
    gestor, especial,
    'desativar', 'ativo', motivo, '42501'
  );

  PERFORM pg_temp.rejeitar(
    '17 - Acao desconhecida rejeitada',
    gestor, usuario,
    'apagar', 'ativo', motivo, '22023'
  );

  PERFORM pg_temp.rejeitar(
    '18 - Situacao esperada invalida',
    gestor, usuario,
    'desativar', 'desconhecido', motivo, '22023'
  );

  PERFORM pg_temp.rejeitar(
    '19 - Motivo ausente rejeitado',
    gestor, usuario,
    'desativar', 'ativo', NULL, '22023'
  );

  PERFORM pg_temp.rejeitar(
    '20 - Motivo curto rejeitado',
    gestor, usuario,
    'desativar', 'ativo', 'ABC', '22023'
  );

  PERFORM pg_temp.rejeitar(
    '21 - Motivo acima do limite',
    gestor, usuario,
    'desativar', 'ativo', repeat('A',501), '22023'
  );

  PERFORM pg_temp.rejeitar(
    '22 - Caractere de controle rejeitado',
    gestor, usuario,
    'desativar', 'ativo', E'Motivo\ninvalido', '22023'
  );

  PERFORM pg_temp.rejeitar(
    '23 - Estado desatualizado rejeitado',
    gestor, usuario,
    'desativar', 'inativo', motivo, '40001'
  );

  PERFORM pg_temp.rejeitar(
    '24 - Reativacao de usuario ativo rejeitada',
    gestor, usuario,
    'reativar', 'ativo', motivo, '22023'
  );

  PERFORM set_config(
    'request.jwt.claim.sub',
    gestor::text,
    true
  );

  retorno :=
    excelencia_usuarios_privado_piloto
      .alterar_situacao_usuario(
        usuario, 'desativar', 'ativo', motivo
      );

  PERFORM pg_temp.verificar(
    '25 - Desativacao confirmada',
    retorno->>'situacao' = 'inativo'
    AND retorno->'ativo' = 'false'::jsonb
  );

  PERFORM pg_temp.verificar(
    '26 - Perfil efetivamente inativo',
    (
      SELECT ativo IS FALSE
      FROM public.perfis
      WHERE usuario_id = usuario
    )
  );

  PERFORM pg_temp.verificar(
    '27 - Identidade operacional bloqueada',
    pg_temp.resolver(usuario) IS NULL
  );

  PERFORM pg_temp.verificar(
    '28 - Desativacao nao gera exclusao',
    NOT EXISTS (
      SELECT 1
      FROM excelencia_usuarios_privado_piloto.exclusoes
      WHERE usuario_id = usuario
    )
  );

  PERFORM pg_temp.verificar(
    '29 - Vinculos e permissoes preservados',
    pg_temp.estado(usuario)->'identidade' =
      original->'identidade'
    AND pg_temp.estado(usuario)->'filiais' =
      original->'filiais'
    AND pg_temp.estado(usuario)->'permissoes' =
      original->'permissoes'
  );

  PERFORM pg_temp.verificar(
    '30 - Desativacao auditada',
    EXISTS (
      SELECT 1
      FROM public.auditoria
      WHERE usuario_id = gestor
        AND registro_id = usuario::text
        AND acao = 'desativar_usuario'
        AND antes->>'situacao' = 'ativo'
        AND depois->>'situacao' = 'inativo'
        AND depois->>'motivo' = motivo
    )
  );

  PERFORM pg_temp.rejeitar(
    '31 - Repeticao de desativacao bloqueada',
    gestor, usuario,
    'desativar', 'inativo', motivo, '22023'
  );

  UPDATE
    excelencia_identidades_privado_piloto.vinculos
  SET ativo = false
  WHERE usuario_operacional_id = usuario;

  PERFORM pg_temp.rejeitar(
    '32 - Reativacao com identidade invalida',
    gestor, usuario,
    'reativar', 'inativo', motivo, '42501'
  );

  UPDATE
    excelencia_identidades_privado_piloto.vinculos
  SET ativo = true
  WHERE usuario_operacional_id = usuario;

  retorno :=
    excelencia_usuarios_privado_piloto
      .alterar_situacao_usuario(
        usuario, 'reativar', 'inativo', motivo
      );

  PERFORM pg_temp.verificar(
    '33 - Reativacao confirmada',
    retorno->>'situacao' = 'ativo'
    AND retorno->'ativo' = 'true'::jsonb
  );

  PERFORM pg_temp.verificar(
    '34 - Identidade operacional restaurada',
    pg_temp.resolver(usuario) = usuario
  );

  PERFORM pg_temp.verificar(
    '35 - Reativacao auditada',
    EXISTS (
      SELECT 1
      FROM public.auditoria
      WHERE usuario_id = gestor
        AND registro_id = usuario::text
        AND acao = 'reativar_usuario'
        AND antes->>'situacao' = 'inativo'
        AND depois->>'situacao' = 'ativo'
    )
  );

  PERFORM pg_temp.verificar(
    '36 - Estado original restaurado pela reativacao',
    pg_temp.estado(usuario) = original
  );

  retorno :=
    excelencia_usuarios_privado_piloto
      .alterar_situacao_usuario(
        usuario, 'excluir', 'ativo', motivo
      );

  PERFORM pg_temp.verificar(
    '37 - Exclusao logica confirmada',
    retorno->>'situacao' = 'excluido'
    AND retorno->'ativo' = 'false'::jsonb
  );

  PERFORM pg_temp.verificar(
    '38 - Registro de exclusao criado',
    EXISTS (
      SELECT 1
      FROM excelencia_usuarios_privado_piloto.exclusoes e
      WHERE e.usuario_id = usuario
        AND e.excluido_por = gestor
        AND e.excluido_em IS NOT NULL
        AND e.motivo =
          'Homologacao de controle de acesso'
    )
  );

  PERFORM pg_temp.verificar(
    '39 - Perfil excluido continua inativo',
    (
      SELECT ativo IS FALSE
      FROM public.perfis
      WHERE usuario_id = usuario
    )
  );

  PERFORM pg_temp.verificar(
    '40 - Identidade excluida bloqueada',
    pg_temp.resolver(usuario) IS NULL
  );

  PERFORM pg_temp.verificar(
    '41 - Historico e referencias preservados',
    pg_temp.estado(usuario)->'identidade' =
      original->'identidade'
    AND pg_temp.estado(usuario)->'filiais' =
      original->'filiais'
    AND pg_temp.estado(usuario)->'permissoes' =
      original->'permissoes'
  );

  PERFORM pg_temp.verificar(
    '42 - Exclusao auditada',
    EXISTS (
      SELECT 1
      FROM public.auditoria
      WHERE usuario_id = gestor
        AND registro_id = usuario::text
        AND acao = 'excluir_usuario'
        AND antes->>'situacao' = 'ativo'
        AND depois->>'situacao' = 'excluido'
    )
  );

  PERFORM pg_temp.rejeitar(
    '43 - Reativacao de excluido bloqueada',
    gestor, usuario,
    'reativar', 'excluido', motivo, '42501'
  );

  PERFORM pg_temp.rejeitar(
    '44 - Exclusao repetida bloqueada',
    gestor, usuario,
    'excluir', 'excluido', motivo, '42501'
  );

  PERFORM pg_temp.rejeitar(
    '45 - Estado antigo apos exclusao rejeitado',
    gestor, usuario,
    'reativar', 'inativo', motivo, '40001'
  );

  codigo := '00000';

  BEGIN

    PERFORM
      excelencia_usuarios_privado_piloto.editar_usuario(
        usuario,
        'Tentativa de editar excluido',
        ARRAY[
          '92000000-0000-4000-8000-000000000001'
        ]::uuid[],
        ARRAY[
          'Visão geral:Visualizar'
        ]::text[],
        '{}'::jsonb
      );

  EXCEPTION WHEN OTHERS THEN

    GET STACKED DIAGNOSTICS
      codigo = RETURNED_SQLSTATE;

  END;

  PERFORM pg_temp.verificar(
    '46 - Edicao de usuario excluido bloqueada',
    codigo = '42501'
  );

  retorno :=
    excelencia_usuarios_privado_piloto
      .alterar_situacao_usuario(
        inativo, 'excluir', 'inativo', motivo
      );

  PERFORM pg_temp.verificar(
    '47 - Exclusao de usuario inativo permitida',
    retorno->>'situacao' = 'excluido'
  );

  PERFORM pg_temp.verificar(
    '48 - Duas exclusoes registradas',
    (
      SELECT count(*)
      FROM excelencia_usuarios_privado_piloto.exclusoes
    ) = 2
  );

  PERFORM pg_temp.verificar(
    '49 - Quatro operacoes auditadas',
    (SELECT count(*) FROM public.auditoria) = 4
  );

  PERFORM pg_temp.verificar(
    '50 - Sete perfis e registros Auth preservados',
    (SELECT count(*) FROM public.perfis) = 7
    AND (SELECT count(*) FROM auth.users) = 7
  );

  PERFORM pg_temp.verificar(
    '51 - Administrador principal continua ativo',
    pg_temp.resolver(gestor) = gestor
    AND EXISTS (
      SELECT 1
      FROM public.perfis p
      WHERE p.usuario_id = gestor
        AND p.administrador IS TRUE
        AND p.ativo IS TRUE
    )
  );

END;
$$;

SELECT
  count(*) AS total_testes,
  count(*) FILTER (
    WHERE aprovado
  ) AS aprovados,
  count(*) FILTER (
    WHERE NOT aprovado
  ) AS falhas
FROM resultados;

DO $$
BEGIN

  IF (SELECT count(*) FROM resultados) <> 51
     OR EXISTS (
       SELECT 1 FROM resultados WHERE NOT aprovado
     )
  THEN

    RAISE EXCEPTION 'Suite incompleta';

  END IF;

END;
$$;

ROLLBACK;
