-- EXCELENCIA 2027 - ETAPA 12Z.13.3
--
-- PROTOTIPO PARA POSTGRESQL DESCARTAVEL.
-- NAO E MIGRATION. NAO APLICAR EM PRODUCAO.
--
-- Exige sinalizacao explicita do ambiente CI.
-- Os testes usam somente tabelas temporarias.
-- O ROLLBACK final descarta todas as alteracoes.
--
-- Este prototipo NAO confirma notas.
-- O consumo unico definitivo devera participar
-- da mesma transacao que a futura confirmacao.

BEGIN;

DO $$
BEGIN
  IF current_setting(
    'excelencia.ci_descartavel', true
  ) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION
      'Teste permitido somente em CI descartavel';
  END IF;
END $$;

CREATE TEMP TABLE preparacoes_teste (
  identificador uuid PRIMARY KEY,
  usuario_id uuid NOT NULL,
  sha256 text NOT NULL,
  expira_em timestamptz NOT NULL
) ON COMMIT DROP;

CREATE TEMP TABLE consumos_teste (
  identificador uuid PRIMARY KEY,
  usuario_id uuid NOT NULL,
  consumido_em timestamptz NOT NULL
    DEFAULT CURRENT_TIMESTAMP
) ON COMMIT DROP;

DO $$
DECLARE
  v_usuario uuid :=
    '81000000-0000-4000-8000-000000000001';

  v_outro uuid :=
    '81000000-0000-4000-8000-000000000002';

  v_id uuid :=
    '81000000-0000-4000-8000-000000000011';

  v_expirado uuid :=
    '81000000-0000-4000-8000-000000000012';

  v_rollback uuid :=
    '81000000-0000-4000-8000-000000000013';

  v_hash text := repeat('a', 64);
  v_consumido uuid;
BEGIN
  INSERT INTO pg_temp.preparacoes_teste (
    identificador, usuario_id, sha256, expira_em
  ) VALUES
  (
    v_id, v_usuario, v_hash,
    CURRENT_TIMESTAMP + interval '5 minutes'
  ),
  (
    v_expirado, v_usuario, v_hash,
    CURRENT_TIMESTAMP - interval '1 second'
  ),
  (
    v_rollback, v_usuario, v_hash,
    CURRENT_TIMESTAMP + interval '5 minutes'
  );

  -- Consumo unico pela identidade autorizada.
  INSERT INTO pg_temp.consumos_teste (
    identificador, usuario_id
  )
  SELECT p.identificador, p.usuario_id
  FROM pg_temp.preparacoes_teste p
  WHERE p.identificador = v_id
    AND p.usuario_id = v_usuario
    AND p.sha256 = v_hash
    AND p.expira_em > CURRENT_TIMESTAMP
  ON CONFLICT (identificador) DO NOTHING
  RETURNING identificador INTO v_consumido;

  IF v_consumido IS DISTINCT FROM v_id THEN
    RAISE EXCEPTION 'Primeiro consumo falhou';
  END IF;

  -- Mesmo identificador nao pode ser consumido
  -- uma segunda vez.
  v_consumido := NULL;

  INSERT INTO pg_temp.consumos_teste (
    identificador, usuario_id
  )
  SELECT p.identificador, p.usuario_id
  FROM pg_temp.preparacoes_teste p
  WHERE p.identificador = v_id
    AND p.usuario_id = v_usuario
    AND p.sha256 = v_hash
    AND p.expira_em > CURRENT_TIMESTAMP
  ON CONFLICT (identificador) DO NOTHING
  RETURNING identificador INTO v_consumido;

  IF v_consumido IS NOT NULL THEN
    RAISE EXCEPTION 'Replay aceito indevidamente';
  END IF;

  -- Outro usuario nao pode consumir o envelope.
  v_consumido := NULL;

  INSERT INTO pg_temp.consumos_teste (
    identificador, usuario_id
  )
  SELECT p.identificador, p.usuario_id
  FROM pg_temp.preparacoes_teste p
  WHERE p.identificador = v_rollback
    AND p.usuario_id = v_outro
    AND p.sha256 = v_hash
    AND p.expira_em > CURRENT_TIMESTAMP
  ON CONFLICT (identificador) DO NOTHING
  RETURNING identificador INTO v_consumido;

  IF v_consumido IS NOT NULL THEN
    RAISE EXCEPTION 'Outro usuario aceito';
  END IF;

  -- Preparacao expirada nao pode ser consumida.
  v_consumido := NULL;

  INSERT INTO pg_temp.consumos_teste (
    identificador, usuario_id
  )
  SELECT p.identificador, p.usuario_id
  FROM pg_temp.preparacoes_teste p
  WHERE p.identificador = v_expirado
    AND p.usuario_id = v_usuario
    AND p.sha256 = v_hash
    AND p.expira_em > CURRENT_TIMESTAMP
  ON CONFLICT (identificador) DO NOTHING
  RETURNING identificador INTO v_consumido;

  IF v_consumido IS NOT NULL THEN
    RAISE EXCEPTION 'Envelope expirado aceito';
  END IF;

  -- Simula uma falha apos o consumo, dentro de
  -- uma subtransacao PL/pgSQL.
  -- A insercao deve ser revertida integralmente.
  BEGIN
    INSERT INTO pg_temp.consumos_teste (
      identificador, usuario_id
    ) VALUES (
      v_rollback, v_usuario
    );

    RAISE EXCEPTION 'Falha ficticia de importacao';
  EXCEPTION
    WHEN raise_exception THEN
      NULL;
  END;

  IF EXISTS (
    SELECT 1
    FROM pg_temp.consumos_teste
    WHERE identificador = v_rollback
  ) THEN
    RAISE EXCEPTION 'Rollback do consumo falhou';
  END IF;

  IF (
    SELECT count(*)
    FROM pg_temp.consumos_teste
  ) <> 1 THEN
    RAISE EXCEPTION 'Quantidade de consumos invalida';
  END IF;

  RAISE NOTICE 'APROVADO: primeiro consumo';
  RAISE NOTICE 'APROVADO: replay bloqueado';
  RAISE NOTICE 'APROVADO: outro usuario bloqueado';
  RAISE NOTICE 'APROVADO: expiracao bloqueada';
  RAISE NOTICE 'APROVADO: rollback de consumo';
END $$;

ROLLBACK;

-- Protecao real contra concorrencia entre conexoes
-- sera testada separadamente no PostgreSQL descartavel.
-- Nenhuma permissao EXECUTE e concedida neste arquivo.
