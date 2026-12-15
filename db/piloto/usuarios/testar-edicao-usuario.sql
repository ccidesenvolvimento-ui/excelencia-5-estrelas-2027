BEGIN;

SET LOCAL statement_timeout = '30s';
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

  INSERT INTO resultados
  VALUES (p_teste, p_condicao IS TRUE);

  IF p_condicao IS NOT TRUE THEN
    RAISE EXCEPTION 'FALHA: %', p_teste;
  END IF;

  RAISE NOTICE 'APROVADO: %', p_teste;

END;
$$;

CREATE FUNCTION pg_temp.estado_usuario(
  p_usuario uuid
)
RETURNS jsonb
LANGUAGE sql
AS $$
  SELECT jsonb_build_object(
    'nome', p.nome,
    'administrador', p.administrador,
    'ativo', p.ativo,
    'filiais', coalesce((
      SELECT jsonb_agg(filial_id ORDER BY filial_id)
      FROM public.filiais_usuario
      WHERE usuario_id = p_usuario
    ), '[]'::jsonb),
    'permissoes', coalesce((
      SELECT jsonb_agg(permissao ORDER BY permissao)
      FROM public.permissoes_usuario
      WHERE usuario_id = p_usuario
    ), '[]'::jsonb)
  )
  FROM public.perfis p
  WHERE p.usuario_id = p_usuario;
$$;

CREATE FUNCTION pg_temp.esperar_rejeicao(
  p_teste text,
  p_gestor uuid,
  p_usuario uuid,
  p_nome text,
  p_filiais uuid[],
  p_permissoes text[],
  p_estado jsonb,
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

  v_antes := pg_temp.estado_usuario(p_usuario);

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
      excelencia_usuarios_privado_piloto.editar_usuario(
        p_usuario,
        p_nome,
        p_filiais,
        p_permissoes,
        p_estado
      );

  EXCEPTION WHEN OTHERS THEN

    GET STACKED DIAGNOSTICS
      v_codigo = RETURNED_SQLSTATE;

  END;

  PERFORM pg_temp.verificar(
    p_teste,
    v_codigo = p_codigo
    AND pg_temp.estado_usuario(p_usuario)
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

  filial_a CONSTANT uuid :=
    '92000000-0000-4000-8000-000000000001';

  filial_b CONSTANT uuid :=
    '92000000-0000-4000-8000-000000000002';

  filial_externa CONSTANT uuid :=
    '92000000-0000-4000-8000-000000000003';

  filial_inativa CONSTANT uuid :=
    '92000000-0000-4000-8000-000000000004';

  permissoes CONSTANT text[] :=
    ARRAY['Visão geral:Visualizar'];

  estado_original jsonb;
  estado_atual jsonb;
  retorno jsonb;
  identidade_original jsonb;
  total_auditoria bigint;

BEGIN

  PERFORM pg_temp.verificar(
    '01 - Sete perfis ficticios disponiveis',
    (SELECT count(*) FROM public.perfis) = 7
  );

  PERFORM pg_temp.verificar(
    '02 - Quatro filiais ficticias disponiveis',
    (SELECT count(*) FROM public.filiais) = 4
  );

  PERFORM pg_temp.verificar(
    '03 - Auditoria inicialmente vazia',
    (SELECT count(*) FROM public.auditoria) = 0
  );

  estado_original :=
    pg_temp.estado_usuario(usuario);

  SELECT to_jsonb(v)
  INTO identidade_original
  FROM excelencia_identidades_privado_piloto.vinculos v
  WHERE v.usuario_operacional_id = usuario;

  RAISE NOTICE '--- Testar rejeicoes ---';

  PERFORM pg_temp.esperar_rejeicao(
    '04 - Sessao ausente rejeitada',
    NULL,
    usuario,
    'Nome alterado',
    ARRAY[filial_a],
    permissoes,
    estado_original,
    '42501'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '05 - Usuario comum nao administra contas',
    externo,
    usuario,
    'Nome alterado',
    ARRAY[filial_a],
    permissoes,
    estado_original,
    '42501'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '06 - Administrador sem permissao rejeitado',
    sem_permissao,
    usuario,
    'Nome alterado',
    ARRAY[filial_a],
    permissoes,
    estado_original,
    '42501'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '07 - Autoedicao administrativa bloqueada',
    gestor,
    gestor,
    'Nome alterado',
    ARRAY[filial_a],
    permissoes,
    pg_temp.estado_usuario(gestor),
    '42501'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '08 - Edicao de outro administrador bloqueada',
    gestor,
    administrador,
    'Nome alterado',
    ARRAY[filial_a],
    permissoes,
    pg_temp.estado_usuario(administrador),
    '42501'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '09 - Usuario inativo protegido',
    gestor,
    inativo,
    'Nome alterado',
    ARRAY[filial_a],
    permissoes,
    pg_temp.estado_usuario(inativo),
    '42501'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '10 - Usuario fora do escopo protegido',
    gestor,
    externo,
    'Nome alterado',
    ARRAY[filial_a],
    permissoes,
    pg_temp.estado_usuario(externo),
    '42501'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '11 - Privilegios especiais protegidos',
    gestor,
    especial,
    'Nome alterado',
    ARRAY[filial_a],
    permissoes,
    pg_temp.estado_usuario(especial),
    '42501'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '12 - Nova filial externa rejeitada',
    gestor,
    usuario,
    'Nome alterado',
    ARRAY[filial_externa],
    permissoes,
    estado_original,
    '42501'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '13 - Filial inativa rejeitada',
    gestor,
    usuario,
    'Nome alterado',
    ARRAY[filial_inativa],
    permissoes,
    estado_original,
    '42501'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '14 - Permissao administrativa nao delegavel',
    gestor,
    usuario,
    'Nome alterado',
    ARRAY[filial_a],
    ARRAY[
      'Visão geral:Visualizar',
      'Configurações:Editar'
    ],
    estado_original,
    '42501'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '15 - Permissao nao possuida pelo gestor',
    gestor,
    usuario,
    'Nome alterado',
    ARRAY[filial_a],
    ARRAY['Pendências:Visualizar'],
    estado_original,
    '42501'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '16 - Nome invalido rejeitado',
    gestor,
    usuario,
    'AB',
    ARRAY[filial_a],
    permissoes,
    estado_original,
    '22023'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '17 - Nome nulo rejeitado',
    gestor,
    usuario,
    NULL,
    ARRAY[filial_a],
    permissoes,
    estado_original,
    '22023'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '18 - Lista vazia de filiais rejeitada',
    gestor,
    usuario,
    'Nome alterado',
    ARRAY[]::uuid[],
    permissoes,
    estado_original,
    '22023'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '19 - Lista vazia de permissoes rejeitada',
    gestor,
    usuario,
    'Nome alterado',
    ARRAY[filial_a],
    ARRAY[]::text[],
    estado_original,
    '22023'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '20 - Filiais duplicadas rejeitadas',
    gestor,
    usuario,
    'Nome alterado',
    ARRAY[filial_a, filial_a],
    permissoes,
    estado_original,
    '22023'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '21 - Permissoes duplicadas rejeitadas',
    gestor,
    usuario,
    'Nome alterado',
    ARRAY[filial_a],
    ARRAY[
      'Visão geral:Visualizar',
      'Visão geral:Visualizar'
    ],
    estado_original,
    '22023'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '22 - Filial nula rejeitada',
    gestor,
    usuario,
    'Nome alterado',
    ARRAY[NULL::uuid],
    permissoes,
    estado_original,
    '22023'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '23 - Permissao nula rejeitada',
    gestor,
    usuario,
    'Nome alterado',
    ARRAY[filial_a],
    ARRAY[NULL::text],
    estado_original,
    '22023'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '24 - Importacao granular sem permissoes base',
    gestor,
    usuario,
    'Nome alterado',
    ARRAY[filial_a],
    ARRAY[
      'Visão geral:Visualizar',
      'importar:produtividade'
    ],
    estado_original,
    '22023'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '25 - Exportacao sem visualizacao correspondente',
    gestor,
    usuario,
    'Nome alterado',
    ARRAY[filial_a],
    ARRAY[
      'Visão geral:Visualizar',
      'Ranking e relatórios:Exportar'
    ],
    estado_original,
    '22023'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '26 - Estado esperado ausente rejeitado',
    gestor,
    usuario,
    'Nome alterado',
    ARRAY[filial_a],
    permissoes,
    NULL,
    '22023'
  );

  PERFORM pg_temp.esperar_rejeicao(
    '27 - Estado esperado desatualizado rejeitado',
    gestor,
    usuario,
    'Nome alterado',
    ARRAY[filial_a],
    permissoes,
    estado_original ||
      jsonb_build_object('nome', 'Estado anterior'),
    '40001'
  );

  RAISE NOTICE '--- Testar edicao autorizada ---';

  PERFORM set_config(
    'request.jwt.claim.sub',
    gestor::text,
    true
  );

  retorno :=
    excelencia_usuarios_privado_piloto.editar_usuario(
      usuario,
      '  Usuario editado no laboratorio  ',
      ARRAY[filial_b],
      ARRAY[
        'Visão geral:Visualizar',
        'Ranking e relatórios:Visualizar'
      ],
      estado_original
    );

  estado_atual :=
    pg_temp.estado_usuario(usuario);

  PERFORM pg_temp.verificar(
    '28 - Edicao autorizada confirmada',
    retorno->>'usuarioId' = usuario::text
    AND retorno->'alterado' = 'true'::jsonb
  );

  PERFORM pg_temp.verificar(
    '29 - Nome atualizado e normalizado',
    estado_atual->>'nome' =
      'Usuario editado no laboratorio'
  );

  PERFORM pg_temp.verificar(
    '30 - Filial anterior removida',
    NOT EXISTS (
      SELECT 1
      FROM public.filiais_usuario
      WHERE usuario_id = usuario
        AND filial_id = filial_a
    )
  );

  PERFORM pg_temp.verificar(
    '31 - Nova filial vinculada',
    estado_atual->'filiais' =
      jsonb_build_array(filial_b)
  );

  PERFORM pg_temp.verificar(
    '32 - Permissoes atualizadas',
    jsonb_array_length(
      estado_atual->'permissoes'
    ) = 2
    AND estado_atual->'permissoes' @>
      '["Visão geral:Visualizar",
        "Ranking e relatórios:Visualizar"]'::jsonb
  );

  PERFORM pg_temp.verificar(
    '33 - Condicao administrativa preservada',
    estado_atual->'administrador' =
      'false'::jsonb
  );

  PERFORM pg_temp.verificar(
    '34 - Estado ativo preservado',
    estado_atual->'ativo' = 'true'::jsonb
  );

  PERFORM pg_temp.verificar(
    '35 - Identidade Auth preservada',
    (
      SELECT to_jsonb(v)
      FROM excelencia_identidades_privado_piloto.vinculos v
      WHERE v.usuario_operacional_id = usuario
    ) = identidade_original
  );

  PERFORM pg_temp.verificar(
    '36 - Resposta corresponde ao estado persistido',
    retorno->'estado' = estado_atual
  );

  PERFORM pg_temp.verificar(
    '37 - Auditoria criada exatamente uma vez',
    (
      SELECT count(*)
      FROM public.auditoria
    ) = 1
  );

  PERFORM pg_temp.verificar(
    '38 - Auditoria registra responsavel e alvo',
    EXISTS (
      SELECT 1
      FROM public.auditoria
      WHERE usuario_id = gestor
        AND registro_id = usuario::text
        AND tabela = 'perfis'
        AND acao = 'edicao_usuario'
    )
  );

  PERFORM pg_temp.verificar(
    '39 - Auditoria registra antes e depois',
    EXISTS (
      SELECT 1
      FROM public.auditoria
      WHERE usuario_id = gestor
        AND registro_id = usuario::text
        AND antes = estado_original
        AND depois = estado_atual
    )
  );

  RAISE NOTICE '--- Testar repeticao e conflito ---';

  retorno :=
    excelencia_usuarios_privado_piloto.editar_usuario(
      usuario,
      'Usuario editado no laboratorio',
      ARRAY[filial_b],
      ARRAY[
        'Visão geral:Visualizar',
        'Ranking e relatórios:Visualizar'
      ],
      estado_atual
    );

  PERFORM pg_temp.verificar(
    '40 - Edicao sem mudanca nao grava novamente',
    retorno->'alterado' = 'false'::jsonb
    AND retorno->'estado' = estado_atual
    AND (
      SELECT count(*) FROM public.auditoria
    ) = 1
  );

  PERFORM pg_temp.esperar_rejeicao(
    '41 - Reenvio de estado antigo rejeitado',
    gestor,
    usuario,
    'Outra alteracao',
    ARRAY[filial_a],
    permissoes,
    estado_original,
    '40001'
  );

  retorno :=
    excelencia_usuarios_privado_piloto.editar_usuario(
      usuario,
      'Usuario editado no laboratorio',
      ARRAY[filial_a],
      permissoes,
      estado_atual
    );

  PERFORM pg_temp.verificar(
    '42 - Revogacao de permissao efetivada',
    NOT EXISTS (
      SELECT 1
      FROM public.permissoes_usuario
      WHERE usuario_id = usuario
        AND permissao =
          'Ranking e relatórios:Visualizar'
    )
    AND retorno->'alterado' = 'true'::jsonb
  );

  PERFORM pg_temp.verificar(
    '43 - Segunda alteracao auditada',
    (
      SELECT count(*) FROM public.auditoria
    ) = 2
  );

  SELECT count(*)
  INTO total_auditoria
  FROM public.auditoria;

  estado_atual :=
    pg_temp.estado_usuario(usuario);

  BEGIN

    PERFORM
      excelencia_usuarios_privado_piloto.editar_usuario(
        usuario,
        'Edicao que sera revertida',
        ARRAY[filial_b],
        permissoes,
        estado_atual
      );

    RAISE EXCEPTION 'Reversao intencional'
      USING ERRCODE = 'P9001';

  EXCEPTION WHEN SQLSTATE 'P9001' THEN

    NULL;

  END;

  PERFORM pg_temp.verificar(
    '44 - Reversao integral da operacao',
    pg_temp.estado_usuario(usuario) = estado_atual
    AND (
      SELECT count(*) FROM public.auditoria
    ) = total_auditoria
  );

  PERFORM pg_temp.verificar(
    '45 - Total de usuarios preservado',
    (SELECT count(*) FROM public.perfis) = 7
    AND (SELECT count(*) FROM auth.users) = 7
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

  IF (
    SELECT count(*) FROM resultados
  ) <> 45 OR EXISTS (
    SELECT 1 FROM resultados WHERE NOT aprovado
  ) THEN

    RAISE EXCEPTION 'Suite incompleta ou reprovada';

  END IF;

END;
$$;

ROLLBACK;
