
CREATE TABLE
  excelencia_usuarios_privado_piloto.solicitacoes (
    id uuid PRIMARY KEY,
    administrador_id uuid NOT NULL
      REFERENCES public.perfis(usuario_id),
    usuario_id uuid NOT NULL UNIQUE,
    auth_usuario_id uuid UNIQUE,
    email text NOT NULL UNIQUE,
    nome text NOT NULL,
    filiais uuid[] NOT NULL,
    permissoes text[] NOT NULL,
    estado text NOT NULL DEFAULT 'reservado',
    criado_em timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz NOT NULL DEFAULT now(),

    CHECK (email = lower(btrim(email))),
    CHECK (char_length(email) BETWEEN 3 AND 254),
    CHECK (char_length(nome) BETWEEN 3 AND 120),
    CHECK (cardinality(filiais) BETWEEN 1 AND 200),
    CHECK (cardinality(permissoes) BETWEEN 1 AND 32),

    CHECK (estado IN (
      'reservado',
      'auth_em_execucao',
      'auth_criado',
      'concluido',
      'conciliacao_necessaria',
      'recusado'
    )),

    CHECK (
      estado NOT IN ('auth_criado','concluido')
      OR auth_usuario_id IS NOT NULL
    )
  );

ALTER TABLE
  excelencia_usuarios_privado_piloto.solicitacoes
ENABLE ROW LEVEL SECURITY;

ALTER TABLE
  excelencia_usuarios_privado_piloto.solicitacoes
FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  excelencia_usuarios_privado_piloto.solicitacoes
FROM PUBLIC, anon, authenticated,
  excelencia_usuarios_gateway_piloto;
