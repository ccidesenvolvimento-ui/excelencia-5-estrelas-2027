-- PROTOTIPO TRANSACIONAL EXCLUSIVO DO CI.
-- Nenhuma estrutura persiste apos o teste.
BEGIN;

DO $$
BEGIN
  IF current_database() <> 'excelencia5_homologacao'
     OR current_setting(
       'excelencia.ci_descartavel', true
     ) IS DISTINCT FROM 'true'
     OR current_user <> 'excelencia5_app'
  THEN
    RAISE EXCEPTION
      'Execucao permitida somente no CI descartavel';
  END IF;
END $$;

-- EXCELENCIA 2027 - ETAPA 12Z.13.4.4
--
-- PROPOSTA DE TABELA PERSISTENTE.
-- NAO E MIGRATION DE PRODUCAO.
-- NAO EXECUTAR MANUALMENTE NO CLOUD.
-- NAO APLICAR NO BANCO CORPORATIVO.
--
-- Este arquivo nao altera a RPC atual.
-- Nenhum usuario recebe acesso direto.
--
-- Dependencias:
--   auth.users
--   public.importacoes
--
-- Aplicacao futura exige fluxo autenticado
-- de persistencia e confirmacao atomica.

-- A tabela e criada pela candidata 50
-- anteriormente no mesmo banco descartavel.
-- Este arquivo executa apenas fixtures e testes.



-- Nenhuma politica de acesso e criada.
--
-- Nao incluir GRANT para authenticated.
-- Nao incluir acesso direto pelo navegador.
-- Nao criar RPC de escrita nesta proposta.
--
-- Pendencias obrigatorias:
-- 1. Definir persistencia autenticada no servidor.
-- 2. Validar HMAC antes da persistencia.
-- 3. Associar identificador ao usuario e arquivo.
-- 4. Verificar autorizacao transacional.
-- 5. Consumir na mesma transacao da importacao.
-- 6. Impedir que a RPC antiga contorne o consumo.
-- 7. Testar concorrencia, rollback e expiracao.
-- 8. Definir retencao e limpeza de preparacoes.

-- Testes com identidades e importacao ficticias.
DO $$
DECLARE
  v_usuario uuid :=
    '77000000-0000-4000-8000-000000000001';

  v_importacao uuid :=
    '77000000-0000-4000-8000-000000000099';

  v_id char(32) :=
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

  v_linhas integer;
  v_bloqueou boolean := false;
BEGIN
  IF has_table_privilege(
    'authenticated',
    'public.preparacoes_notas',
    'SELECT'
  ) OR has_table_privilege(
    'authenticated',
    'public.preparacoes_notas',
    'INSERT'
  ) OR has_table_privilege(
    'authenticated',
    'public.preparacoes_notas',
    'UPDATE'
  ) OR has_table_privilege(
    'anon',
    'public.preparacoes_notas',
    'SELECT'
  ) THEN
    RAISE EXCEPTION
      'Permissao direta indevida';
  END IF;

  INSERT INTO auth.users(id)
  VALUES (v_usuario);

  INSERT INTO public.importacoes (
    id, tipo, arquivo_nome,
    sha256, estado, total_linhas, criado_por
  ) VALUES (
    v_importacao,
    'produtividade',
    'teste-ci.xlsx',
    repeat('b', 64),
    'validando',
    1,
    v_usuario
  );

  INSERT INTO public.preparacoes_notas (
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
  ) VALUES (
    v_id,
    v_usuario,
    'produtividade',
    'teste-ci.xlsx',
    repeat('b', 64),
    repeat('c', 64),
    repeat('d', 64),
    1,
    statement_timestamp(),
    statement_timestamp() + interval '5 minutes'
  );

  -- Consumo autorizado.
  UPDATE public.preparacoes_notas
  SET consumido_em = clock_timestamp(),
      importacao_id = v_importacao
  WHERE identificador = v_id
    AND usuario_id = v_usuario
    AND tipo = 'produtividade'
    AND sha256 = repeat('b', 64)
    AND consumido_em IS NULL
    AND expira_em > clock_timestamp();

  GET DIAGNOSTICS v_linhas = ROW_COUNT;

  IF v_linhas <> 1 THEN
    RAISE EXCEPTION
      'Primeiro consumo falhou';
  END IF;

  -- Reutilizacao do mesmo identificador.
  UPDATE public.preparacoes_notas
  SET consumido_em = clock_timestamp()
  WHERE identificador = v_id
    AND consumido_em IS NULL;

  GET DIAGNOSTICS v_linhas = ROW_COUNT;

  IF v_linhas <> 0 THEN
    RAISE EXCEPTION
      'Replay aceito';
  END IF;

  -- Duas preparacoes nao podem apontar
  -- para a mesma importacao consumida.
  BEGIN
    INSERT INTO public.preparacoes_notas (
      identificador,
      usuario_id,
      tipo,
      arquivo_nome,
      sha256,
      resumo_registros,
      assinatura_vinculo,
      quantidade,
      criado_em,
      expira_em,
      consumido_em,
      importacao_id
    ) VALUES (
      'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
      v_usuario,
      'produtividade',
      'segundo-ci.xlsx',
      repeat('e', 64),
      repeat('f', 64),
      repeat('a', 64),
      1,
      statement_timestamp(),
      statement_timestamp() + interval '5 minutes',
      clock_timestamp(),
      v_importacao
    );

  EXCEPTION WHEN unique_violation THEN
    v_bloqueou := true;
  END;

  IF NOT v_bloqueou THEN
    RAISE EXCEPTION
      'Importacao duplicada aceita';
  END IF;

  IF (
    SELECT count(*)
    FROM public.preparacoes_notas
    WHERE importacao_id = v_importacao
      AND consumido_em IS NOT NULL
  ) <> 1 THEN
    RAISE EXCEPTION
      'Consumo persistente inconsistente';
  END IF;

  RAISE NOTICE
    'APROVADO: referencias e restricoes';
  RAISE NOTICE
    'APROVADO: permissoes diretas bloqueadas';
  RAISE NOTICE
    'APROVADO: consumo unico';
  RAISE NOTICE
    'APROVADO: importacao unica';
END $$;

-- Inclui DDL, fixtures e testes no rollback.
ROLLBACK;
