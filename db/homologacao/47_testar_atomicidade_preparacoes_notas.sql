-- EXCELENCIA 2027 - ETAPA 12Z.13.4.2
-- Teste de atomicidade em PostgreSQL descartavel.
-- NAO E MIGRATION. NAO APLICAR NO CLOUD.
-- Usa apenas estruturas temporarias ficticias.
-- Nao executa a RPC real de confirmacao.

BEGIN;

DO $$
BEGIN
  IF current_database()
     <> 'excelencia5_homologacao'
     OR current_setting(
       'excelencia.ci_descartavel', true
     ) IS DISTINCT FROM 'true'
  THEN
    RAISE EXCEPTION
      'Teste exige PostgreSQL descartavel';
  END IF;
END $$;

CREATE TEMP TABLE preparacoes_12z1342 (
  identificador text PRIMARY KEY,
  usuario_id uuid NOT NULL,
  sha256 text NOT NULL,
  expira_em timestamptz NOT NULL,
  consumido boolean NOT NULL DEFAULT false
) ON COMMIT DROP;

CREATE TEMP TABLE notas_12z1342 (
  identificador text PRIMARY KEY,
  preparacao_id text NOT NULL
) ON COMMIT DROP;

CREATE TEMP TABLE auditoria_12z1342 (
  identificador text PRIMARY KEY,
  nota_id text NOT NULL
) ON COMMIT DROP;

DO $$
DECLARE
  v_usuario uuid :=
    '81000000-0000-4000-8000-000000000001';

  v_outro uuid :=
    '81000000-0000-4000-8000-000000000002';

  v_hash text := repeat('a', 64);
  v_linhas integer;
  v_falha_detectada boolean := false;
BEGIN
  INSERT INTO pg_temp.preparacoes_12z1342 (
    identificador,
    usuario_id,
    sha256,
    expira_em
  ) VALUES
    (
      'preparacao-falha',
      v_usuario,
      v_hash,
      clock_timestamp() + interval '5 minutes'
    ),
    (
      'preparacao-sucesso',
      v_usuario,
      v_hash,
      clock_timestamp() + interval '5 minutes'
    ),
    (
      'preparacao-expirada',
      v_usuario,
      v_hash,
      clock_timestamp() - interval '1 minute'
    );

  -- Auditoria preexistente provoca erro ficticio.
  INSERT INTO pg_temp.auditoria_12z1342 (
    identificador, nota_id
  ) VALUES (
    'auditoria-conflitante',
    'nota-anterior'
  );

  -- Usuario diferente nao pode consumir.
  UPDATE pg_temp.preparacoes_12z1342
  SET consumido = true
  WHERE identificador = 'preparacao-sucesso'
    AND usuario_id = v_outro
    AND sha256 = v_hash
    AND expira_em > clock_timestamp()
    AND consumido = false;

  GET DIAGNOSTICS v_linhas = ROW_COUNT;

  IF v_linhas <> 0 THEN
    RAISE EXCEPTION 'Outro usuario consumiu';
  END IF;

  -- Preparacao expirada nao pode ser consumida.
  UPDATE pg_temp.preparacoes_12z1342
  SET consumido = true
  WHERE identificador = 'preparacao-expirada'
    AND usuario_id = v_usuario
    AND sha256 = v_hash
    AND expira_em > clock_timestamp()
    AND consumido = false;

  GET DIAGNOSTICS v_linhas = ROW_COUNT;

  IF v_linhas <> 0 THEN
    RAISE EXCEPTION 'Preparacao expirada consumida';
  END IF;

  -- SIMULACAO DE FALHA:
  -- consumo, nota e auditoria compartilham
  -- a mesma subtransacao.
  BEGIN
    UPDATE pg_temp.preparacoes_12z1342
    SET consumido = true
    WHERE identificador = 'preparacao-falha'
      AND usuario_id = v_usuario
      AND sha256 = v_hash
      AND expira_em > clock_timestamp()
      AND consumido = false;

    GET DIAGNOSTICS v_linhas = ROW_COUNT;

    IF v_linhas <> 1 THEN
      RAISE EXCEPTION
        'Falha: preparacao nao consumida';
    END IF;

    INSERT INTO pg_temp.notas_12z1342 (
      identificador, preparacao_id
    ) VALUES (
      'nota-falha', 'preparacao-falha'
    );

    -- Deve falhar devido a chave primaria duplicada.
    INSERT INTO pg_temp.auditoria_12z1342 (
      identificador, nota_id
    ) VALUES (
      'auditoria-conflitante', 'nota-falha'
    );

    RAISE EXCEPTION
      'Erro esperado nao ocorreu';

  EXCEPTION
    WHEN unique_violation THEN
      v_falha_detectada := true;
  END;

  IF NOT v_falha_detectada THEN
    RAISE EXCEPTION
      'Falha de auditoria nao detectada';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_temp.preparacoes_12z1342
    WHERE identificador = 'preparacao-falha'
      AND consumido = true
  ) THEN
    RAISE EXCEPTION
      'Consumo nao revertido apos falha';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_temp.notas_12z1342
    WHERE identificador = 'nota-falha'
  ) THEN
    RAISE EXCEPTION
      'Nota nao revertida apos falha';
  END IF;

  IF (
    SELECT count(*)
    FROM pg_temp.auditoria_12z1342
  ) <> 1 THEN
    RAISE EXCEPTION
      'Auditoria inconsistente apos falha';
  END IF;

  RAISE NOTICE
    'APROVADO: falha reverte consumo e nota';

  -- SIMULACAO DE SUCESSO:
  -- as tres operacoes concluem juntas.
  UPDATE pg_temp.preparacoes_12z1342
  SET consumido = true
  WHERE identificador = 'preparacao-sucesso'
    AND usuario_id = v_usuario
    AND sha256 = v_hash
    AND expira_em > clock_timestamp()
    AND consumido = false;

  GET DIAGNOSTICS v_linhas = ROW_COUNT;

  IF v_linhas <> 1 THEN
    RAISE EXCEPTION
      'Primeiro consumo valido falhou';
  END IF;

  INSERT INTO pg_temp.notas_12z1342 (
    identificador, preparacao_id
  ) VALUES (
    'nota-sucesso', 'preparacao-sucesso'
  );

  INSERT INTO pg_temp.auditoria_12z1342 (
    identificador, nota_id
  ) VALUES (
    'auditoria-sucesso', 'nota-sucesso'
  );

  -- Replay deve atualizar zero registros.
  UPDATE pg_temp.preparacoes_12z1342
  SET consumido = true
  WHERE identificador = 'preparacao-sucesso'
    AND usuario_id = v_usuario
    AND sha256 = v_hash
    AND expira_em > clock_timestamp()
    AND consumido = false;

  GET DIAGNOSTICS v_linhas = ROW_COUNT;

  IF v_linhas <> 0 THEN
    RAISE EXCEPTION 'Replay aceito';
  END IF;

  IF (
    SELECT count(*)
    FROM pg_temp.preparacoes_12z1342
    WHERE consumido = true
  ) <> 1
  OR (
    SELECT count(*)
    FROM pg_temp.notas_12z1342
  ) <> 1
  OR (
    SELECT count(*)
    FROM pg_temp.auditoria_12z1342
  ) <> 2 THEN
    RAISE EXCEPTION
      'Resultado transacional inconsistente';
  END IF;

  RAISE NOTICE
    'APROVADO: consumo, nota e auditoria';
  RAISE NOTICE
    'APROVADO: replay bloqueado';
  RAISE NOTICE
    'APROVADO: usuario divergente bloqueado';
  RAISE NOTICE
    'APROVADO: preparacao expirada bloqueada';
END $$;

-- Reverte inclusive os dados ficticios.
ROLLBACK;
