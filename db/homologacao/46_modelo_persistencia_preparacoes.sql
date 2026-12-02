-- EXCELENCIA 2027 - ETAPA 12Z.13.4.1
--
-- PROTOTIPO EXCLUSIVO DE CI DESCARTAVEL.
-- NAO E MIGRATION. NAO APLICAR NO CLOUD.
-- NAO EXECUTAR NO SERVIDOR CORPORATIVO.
--
-- Toda a estrutura e revertida pelo ROLLBACK.
-- Nao modifica a RPC de confirmacao.
-- Nao concede permissao de escrita.

BEGIN;

DO $$
BEGIN
  IF current_setting(
    'excelencia.ci_descartavel', true
  ) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION
      'Exige PostgreSQL descartavel do CI';
  END IF;

  IF current_database()
     <> 'excelencia5_homologacao' THEN
    RAISE EXCEPTION
      'Banco de teste inesperado';
  END IF;
END $$;

CREATE TABLE public.preparacoes_notas_12z134_ci (
  identificador char(32) PRIMARY KEY,
  usuario_id uuid NOT NULL,
  tipo text NOT NULL,
  arquivo_nome text NOT NULL,
  sha256 char(64) NOT NULL,
  resumo_registros char(64) NOT NULL,
  assinatura_hmac char(64) NOT NULL,
  quantidade integer NOT NULL,
  criado_em timestamptz NOT NULL,
  expira_em timestamptz NOT NULL,
  consumido_em timestamptz,
  importacao_id uuid,

  CONSTRAINT preparacao_identificador_formato
    CHECK (
      identificador ~ '^[a-f0-9]{32}$'
    ),

  CONSTRAINT preparacao_tipo_valido
    CHECK (
      tipo IN (
        'produtividade',
        'dirigibilidade',
        'jornada',
        'treinamentos'
      )
    ),

  CONSTRAINT preparacao_arquivo_valido
    CHECK (
      length(arquivo_nome) BETWEEN 6 AND 200
      AND arquivo_nome ~* '\.xlsx$'
    ),

  CONSTRAINT preparacao_hash_valido
    CHECK (
      sha256 ~ '^[a-f0-9]{64}$'
      AND resumo_registros ~ '^[a-f0-9]{64}$'
      AND assinatura_hmac ~ '^[a-f0-9]{64}$'
    ),

  CONSTRAINT preparacao_quantidade_valida
    CHECK (
      quantidade BETWEEN 1 AND 10000
    ),

  CONSTRAINT preparacao_prazo_valido
    CHECK (
      expira_em > criado_em
      AND expira_em <=
        criado_em + interval '5 minutes'
    ),

  CONSTRAINT preparacao_consumo_consistente
    CHECK (
      (consumido_em IS NULL)
      =
      (importacao_id IS NULL)
    )
);

REVOKE ALL ON TABLE
  public.preparacoes_notas_12z134_ci
FROM PUBLIC, anon, authenticated;

ALTER TABLE
  public.preparacoes_notas_12z134_ci
ENABLE ROW LEVEL SECURITY;

-- Sem politicas de acesso para usuarios comuns.
-- A futura operacao confiavel precisa executar
-- a validacao de identidade, HMAC e autorizacao.
--
-- A assinatura HMAC e produzida/verificada
-- no servidor Node; esta tabela nao substitui
-- essa verificacao criptografica.
--
-- A futura confirmacao deve atualizar o consumo
-- na MESMA transacao que insere notas e auditoria.

DO $$
DECLARE
  v_id char(32) :=
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

  v_usuario uuid :=
    '81000000-0000-4000-8000-000000000001';

  v_outro uuid :=
    '81000000-0000-4000-8000-000000000002';

  v_importacao uuid :=
    '81000000-0000-4000-8000-000000000099';

  v_hash char(64) := repeat('b', 64);
  v_assinatura char(64) := repeat('c', 64);
  v_resumo char(64) := repeat('d', 64);
  v_consumido char(32);
BEGIN
  INSERT INTO public.preparacoes_notas_12z134_ci (
    identificador,
    usuario_id,
    tipo,
    arquivo_nome,
    sha256,
    resumo_registros,
    assinatura_hmac,
    quantidade,
    criado_em,
    expira_em
  ) VALUES (
    v_id,
    v_usuario,
    'produtividade',
    'produtividade.xlsx',
    v_hash,
    v_resumo,
    v_assinatura,
    1,
    statement_timestamp(),
    statement_timestamp() + interval '5 minutes'
  );

  -- Usuario diferente nao pode consumir.
  UPDATE public.preparacoes_notas_12z134_ci
  SET consumido_em = clock_timestamp(),
      importacao_id = v_importacao
  WHERE identificador = v_id
    AND usuario_id = v_outro
    AND consumido_em IS NULL
    AND expira_em > clock_timestamp()
  RETURNING identificador INTO v_consumido;

  IF v_consumido IS NOT NULL THEN
    RAISE EXCEPTION 'Outro usuario consumiu';
  END IF;

  -- Hash divergente nao pode consumir.
  UPDATE public.preparacoes_notas_12z134_ci
  SET consumido_em = clock_timestamp(),
      importacao_id = v_importacao
  WHERE identificador = v_id
    AND usuario_id = v_usuario
    AND sha256 = repeat('f', 64)
    AND consumido_em IS NULL
    AND expira_em > clock_timestamp()
  RETURNING identificador INTO v_consumido;

  IF v_consumido IS NOT NULL THEN
    RAISE EXCEPTION 'Hash divergente consumiu';
  END IF;

  -- Primeiro consumo valido.
  UPDATE public.preparacoes_notas_12z134_ci
  SET consumido_em = clock_timestamp(),
      importacao_id = v_importacao
  WHERE identificador = v_id
    AND usuario_id = v_usuario
    AND tipo = 'produtividade'
    AND sha256 = v_hash
    AND resumo_registros = v_resumo
    AND assinatura_hmac = v_assinatura
    AND quantidade = 1
    AND consumido_em IS NULL
    AND expira_em > clock_timestamp()
  RETURNING identificador INTO v_consumido;

  IF v_consumido IS DISTINCT FROM v_id THEN
    RAISE EXCEPTION 'Primeiro consumo falhou';
  END IF;

  -- Segundo consumo do mesmo identificador.
  v_consumido := NULL;

  UPDATE public.preparacoes_notas_12z134_ci
  SET consumido_em = clock_timestamp()
  WHERE identificador = v_id
    AND usuario_id = v_usuario
    AND consumido_em IS NULL
    AND expira_em > clock_timestamp()
  RETURNING identificador INTO v_consumido;

  IF v_consumido IS NOT NULL THEN
    RAISE EXCEPTION 'Replay aceito';
  END IF;

  IF (
    SELECT count(*)
    FROM public.preparacoes_notas_12z134_ci
    WHERE consumido_em IS NOT NULL
      AND importacao_id = v_importacao
  ) <> 1 THEN
    RAISE EXCEPTION 'Consumo inconsistente';
  END IF;

  RAISE NOTICE 'APROVADO: usuario vinculado';
  RAISE NOTICE 'APROVADO: hash vinculado';
  RAISE NOTICE 'APROVADO: primeiro consumo';
  RAISE NOTICE 'APROVADO: replay bloqueado';
END $$;

-- Nenhuma tabela ou dado do prototipo persiste.
ROLLBACK;
