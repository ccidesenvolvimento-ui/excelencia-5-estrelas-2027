-- EXCELENCIA 2027 - ETAPA 12Z.13.4.5
-- CANDIDATA DE MIGRATION, SOMENTE HOMOLOGACAO.
-- NAO APLICAR NO CLOUD OU BANCO CORPORATIVO.
-- NAO AUTORIZADA PARA PRODUCAO.
--
-- Requer revisao de seguranca antes de migrar
-- para supabase/migrations.
--
-- Nao concede acesso ao navegador.
-- Nao cria RPC de confirmacao.
-- Nao habilita gravacao HTTP.

BEGIN;

CREATE TABLE public.preparacoes_notas (
  identificador char(32) PRIMARY KEY,

  usuario_id uuid NOT NULL
    REFERENCES auth.users(id),

  tipo text NOT NULL
    CHECK (
      tipo IN (
        'produtividade',
        'dirigibilidade',
        'jornada',
        'treinamentos'
      )
    ),

  arquivo_nome text NOT NULL,
  sha256 char(64) NOT NULL,
  resumo_registros char(64) NOT NULL,

  assinatura_vinculo char(64) NOT NULL,

  quantidade integer NOT NULL
    CHECK (quantidade BETWEEN 1 AND 10000),

  criado_em timestamptz NOT NULL,
  expira_em timestamptz NOT NULL,

  consumido_em timestamptz,

  importacao_id uuid
    REFERENCES public.importacoes(id),

  CONSTRAINT preparacoes_identificador_valido
    CHECK (
      identificador ~ '^[a-f0-9]{32}$'
    ),

  CONSTRAINT preparacoes_arquivo_valido
    CHECK (
      length(arquivo_nome) BETWEEN 6 AND 200
      AND arquivo_nome ~* '\.xlsx$'
    ),

  CONSTRAINT preparacoes_hashes_validos
    CHECK (
      sha256 ~ '^[a-f0-9]{64}$'
      AND resumo_registros ~ '^[a-f0-9]{64}$'
      AND assinatura_vinculo ~ '^[a-f0-9]{64}$'
    ),

  CONSTRAINT preparacoes_prazo_valido
    CHECK (
      expira_em > criado_em
      AND expira_em <=
        criado_em + interval '5 minutes'
    ),

  CONSTRAINT preparacoes_consumo_consistente
    CHECK (
      (consumido_em IS NULL)
      =
      (importacao_id IS NULL)
    ),

  CONSTRAINT preparacoes_consumo_posterior
    CHECK (
      consumido_em IS NULL
      OR consumido_em >= criado_em
    )
);

-- Uma importacao nao pode estar associada
-- a duas preparacoes consumidas.
CREATE UNIQUE INDEX
  preparacoes_importacao_unica
ON public.preparacoes_notas(importacao_id)
WHERE importacao_id IS NOT NULL;

CREATE INDEX preparacoes_expiracao
ON public.preparacoes_notas(expira_em);

CREATE INDEX preparacoes_usuario
ON public.preparacoes_notas(usuario_id, criado_em);

-- Negacao padrao.
REVOKE ALL ON TABLE public.preparacoes_notas
FROM PUBLIC, anon, authenticated;

ALTER TABLE public.preparacoes_notas
ENABLE ROW LEVEL SECURITY;

COMMIT;
