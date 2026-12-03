-- EXCELENCIA 2027 - ETAPA 13.7.2.2
-- SOMENTE POSTGRESQL DESCARTAVEL DO CI.
-- NAO APLICAR AO BANCO CORPORATIVO.

BEGIN;

DO $$
BEGIN
  IF current_database() <> 'excelencia5_homologacao'
     OR current_user <> 'excelencia5_app'
     OR current_setting(
       'excelencia.ci_descartavel', true
     ) IS DISTINCT FROM 'true'
  THEN
    RAISE EXCEPTION 'Banco descartavel obrigatorio';
  END IF;
END $$;

CREATE ROLE excelencia_importacao_notas_executor_ci
  NOLOGIN
  NOINHERIT
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  NOREPLICATION
  NOBYPASSRLS;

GRANT USAGE ON SCHEMA public, auth
TO excelencia_importacao_notas_executor_ci;

GRANT EXECUTE ON FUNCTION
  auth.uid(),
  public.pode_importar_tipo(text),
  public.pode_ler_filial(uuid),
  public.pode_ler_colaborador(uuid)
TO excelencia_importacao_notas_executor_ci;

-- Leitura de colaboradores para conciliacao
-- e bloqueio transacional do cadastro.

GRANT SELECT ON public.colaboradores
TO excelencia_importacao_notas_executor_ci;

GRANT UPDATE (id) ON public.colaboradores
TO excelencia_importacao_notas_executor_ci;

CREATE POLICY colaboradores_executor_notas_ci
ON public.colaboradores
FOR SELECT
TO excelencia_importacao_notas_executor_ci
USING (
  public.pode_ler_filial(filial_id)
);

-- FOR UPDATE exige privilegio UPDATE.
-- A politica impede a modificacao efetiva.

CREATE POLICY colaboradores_bloqueio_executor_ci
ON public.colaboradores
FOR UPDATE
TO excelencia_importacao_notas_executor_ci
USING (
  public.pode_ler_filial(filial_id)
)
WITH CHECK (false);

-- Catalogo de categorias e historico autorizado.

GRANT SELECT (id, nome)
ON public.categorias
TO excelencia_importacao_notas_executor_ci;

CREATE POLICY categorias_executor_notas_ci
ON public.categorias
FOR SELECT
TO excelencia_importacao_notas_executor_ci
USING (true);

GRANT SELECT (
  colaborador_id,
  categoria_id,
  origem,
  competencia_inicio,
  competencia_fim
)
ON public.historico_categorias
TO excelencia_importacao_notas_executor_ci;

CREATE POLICY historico_executor_notas_ci
ON public.historico_categorias
FOR SELECT
TO excelencia_importacao_notas_executor_ci
USING (
  public.pode_ler_colaborador(colaborador_id)
);

-- Importacoes: consulta de duplicidade global
-- restrita aos quatro tipos permitidos.
-- Nenhuma informacao nominal retorna ao cliente.

GRANT SELECT (
  id, tipo, sha256, estado, criado_por
)
ON public.importacoes
TO excelencia_importacao_notas_executor_ci;

CREATE POLICY importacoes_leitura_executor_ci
ON public.importacoes
FOR SELECT
TO excelencia_importacao_notas_executor_ci
USING (
  auth.uid() IS NOT NULL
  AND tipo IN (
    'produtividade',
    'dirigibilidade',
    'jornada',
    'treinamentos'
  )
  AND public.pode_importar_tipo(tipo)
);

GRANT INSERT (
  tipo,
  arquivo_nome,
  sha256,
  estado,
  total_linhas,
  criado_por
)
ON public.importacoes
TO excelencia_importacao_notas_executor_ci;

CREATE POLICY importacoes_insert_executor_ci
ON public.importacoes
FOR INSERT
TO excelencia_importacao_notas_executor_ci
WITH CHECK (
  criado_por = auth.uid()
  AND estado = 'validando'
  AND tipo IN (
    'produtividade',
    'dirigibilidade',
    'jornada',
    'treinamentos'
  )
  AND public.pode_importar_tipo(tipo)
);

GRANT UPDATE (
  estado,
  confirmado_em,
  detalhes_validacao
)
ON public.importacoes
TO excelencia_importacao_notas_executor_ci;

CREATE POLICY importacoes_update_executor_ci
ON public.importacoes
FOR UPDATE
TO excelencia_importacao_notas_executor_ci
USING (
  criado_por = auth.uid()
  AND estado = 'validando'
  AND tipo IN (
    'produtividade',
    'dirigibilidade',
    'jornada',
    'treinamentos'
  )
  AND public.pode_importar_tipo(tipo)
)
WITH CHECK (
  criado_por = auth.uid()
  AND estado = 'confirmada'
  AND tipo IN (
    'produtividade',
    'dirigibilidade',
    'jornada',
    'treinamentos'
  )
  AND public.pode_importar_tipo(tipo)
);

-- Notas: somente consulta e inclusao.
-- Nenhum UPDATE ou DELETE.

GRANT SELECT (
  id,
  colaborador_id,
  competencia,
  estrela
)
ON public.notas_mensais
TO excelencia_importacao_notas_executor_ci;

CREATE POLICY notas_leitura_executor_ci
ON public.notas_mensais
FOR SELECT
TO excelencia_importacao_notas_executor_ci
USING (
  public.pode_ler_colaborador(colaborador_id)
);

GRANT INSERT (
  colaborador_id,
  competencia,
  estrela,
  nota,
  fonte_dirigibilidade,
  origem,
  importacao_id
)
ON public.notas_mensais
TO excelencia_importacao_notas_executor_ci;

CREATE POLICY notas_insert_executor_ci
ON public.notas_mensais
FOR INSERT
TO excelencia_importacao_notas_executor_ci
WITH CHECK (
  estrela IN (
    'produtividade',
    'dirigibilidade',
    'jornada',
    'treinamentos'
  )
  AND origem = 'planilha'
  AND public.pode_importar_tipo(estrela)
  AND public.pode_ler_colaborador(colaborador_id)
  AND competencia BETWEEN
    DATE '2027-01-01' AND DATE '2027-12-01'
  AND EXISTS (
    SELECT 1
    FROM public.importacoes i
    WHERE i.id = importacao_id
      AND i.criado_por = auth.uid()
      AND i.estado = 'validando'
      AND i.tipo = estrela
  )
);

-- Auditoria: somente inclusao vinculada
-- a identidade autenticada.

GRANT INSERT (
  tabela,
  registro_id,
  acao,
  usuario_id,
  depois
)
ON public.auditoria
TO excelencia_importacao_notas_executor_ci;

GRANT USAGE ON SEQUENCE public.auditoria_id_seq
TO excelencia_importacao_notas_executor_ci;

CREATE POLICY auditoria_insert_executor_ci
ON public.auditoria
FOR INSERT
TO excelencia_importacao_notas_executor_ci
WITH CHECK (
  usuario_id = auth.uid()
  AND tabela = 'notas_mensais'
  AND acao = 'importacao_nota_inclusao'
);

-- A funcao conserva sua implementacao.
-- Somente o proprietario e substituido.

ALTER FUNCTION
  public.confirmar_importacao_notas_pilares(
    text,jsonb,text,text
  )
OWNER TO excelencia_importacao_notas_executor_ci;

REVOKE ALL ON FUNCTION
  public.confirmar_importacao_notas_pilares(
    text,jsonb,text,text
  )
FROM PUBLIC, anon, authenticated,
  excelencia_notas_preparador_ci,
  excelencia_notas_confirmador_ci;

GRANT EXECUTE ON FUNCTION
  public.confirmar_importacao_notas_pilares(
    text,jsonb,text,text
  )
TO excelencia_notas_executor_ci;

COMMIT;
