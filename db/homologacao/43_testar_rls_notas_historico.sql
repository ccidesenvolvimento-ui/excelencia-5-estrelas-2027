-- EXCLUSIVAMENTE PostgreSQL descartavel do GitHub Actions.
-- Todos os dados sao ficticios. ROLLBACK obrigatorio.
BEGIN;

-- Confirmar que as migrations de leitura e ajustes existem.
DO $$
BEGIN
  IF to_regclass('public.ajustes_notas') IS NULL
     OR to_regclass('public.notas_mensais_efetivas') IS NULL
  THEN
    RAISE EXCEPTION 'Migracao de ajustes ausente';
  END IF;

  IF NOT (
    SELECT relrowsecurity
    FROM pg_class
    WHERE oid = 'public.ajustes_notas'::regclass
  ) THEN
    RAISE EXCEPTION 'RLS de ajustes desabilitada';
  END IF;

  IF NOT (
    SELECT relrowsecurity
    FROM pg_class
    WHERE oid = 'public.historico_categorias'::regclass
  ) THEN
    RAISE EXCEPTION 'RLS de historico desabilitada';
  END IF;
END $$;

INSERT INTO auth.users(id) VALUES
 ('73000000-0000-4000-8000-000000000001'),
 ('73000000-0000-4000-8000-000000000002'),
 ('73000000-0000-4000-8000-000000000003'),
 ('73000000-0000-4000-8000-000000000004');

INSERT INTO public.perfis
 (usuario_id,nome,ativo)
VALUES
 ('73000000-0000-4000-8000-000000000001','Responsavel A',true),
 ('73000000-0000-4000-8000-000000000002','Responsavel B',true),
 ('73000000-0000-4000-8000-000000000003','Inativo',false),
 ('73000000-0000-4000-8000-000000000004','Sem filial',true);

INSERT INTO public.empresas(id,codigo,nome)
VALUES
 ('73000000-0000-4000-8000-000000000010','E73','Empresa ficticia');

INSERT INTO public.filiais(id,empresa_id,codigo,nome)
VALUES
 ('73000000-0000-4000-8000-000000000011',
  '73000000-0000-4000-8000-000000000010','A73','Filial A'),
 ('73000000-0000-4000-8000-000000000012',
  '73000000-0000-4000-8000-000000000010','B73','Filial B');

INSERT INTO public.filiais_usuario(usuario_id,filial_id)
VALUES
 ('73000000-0000-4000-8000-000000000001',
  '73000000-0000-4000-8000-000000000011'),
 ('73000000-0000-4000-8000-000000000002',
  '73000000-0000-4000-8000-000000000012'),
 ('73000000-0000-4000-8000-000000000003',
  '73000000-0000-4000-8000-000000000011');

INSERT INTO public.colaboradores
 (id,empresa_id,filial_id,matricula,nome,
  participa_programa,categoria_id,categorizacao_status)
VALUES
 ('73000000-0000-4000-8000-000000000021',
  '73000000-0000-4000-8000-000000000010',
  '73000000-0000-4000-8000-000000000011',
  'TESTE-A73','Pessoa ficticia A',true,2,'manual'),
 ('73000000-0000-4000-8000-000000000022',
  '73000000-0000-4000-8000-000000000010',
  '73000000-0000-4000-8000-000000000012',
  'TESTE-B73','Pessoa ficticia B',true,3,'manual');

-- Colaborador A mudou da categoria 1 para 2 em fevereiro.
-- A categoria atual NAO pode reclassificar a nota de janeiro.
INSERT INTO public.historico_categorias
 (colaborador_id,categoria_id,origem,
  competencia_inicio,competencia_fim)
VALUES
 ('73000000-0000-4000-8000-000000000021',
  1,'manual','2027-01-01','2027-01-31'),
 ('73000000-0000-4000-8000-000000000021',
  2,'manual','2027-02-01',NULL),
 ('73000000-0000-4000-8000-000000000022',
  3,'manual','2027-01-01',NULL);

INSERT INTO public.notas_mensais
 (id,colaborador_id,competencia,estrela,nota,origem)
VALUES
 ('73000000-0000-4000-8000-000000000031',
  '73000000-0000-4000-8000-000000000021',
  '2027-01-01','produtividade',85,'planilha'),
 ('73000000-0000-4000-8000-000000000032',
  '73000000-0000-4000-8000-000000000022',
  '2027-01-01','produtividade',70,'planilha');

INSERT INTO public.ajustes_notas
 (nota_mensal_id,nota_anterior,nota_nova,
  justificativa,usuario_id)
VALUES
 ('73000000-0000-4000-8000-000000000031',
  85,90,'Ajuste administrativo de teste ficticio',
  '73000000-0000-4000-8000-000000000001');

-- Validar historico sem lacunas ou sobreposicoes para A.
DO $$
DECLARE
  quantidade integer;
  categoria_janeiro integer;
  categoria_fevereiro integer;
BEGIN
  SELECT count(*) INTO quantidade
  FROM public.historico_categorias
  WHERE colaborador_id =
    '73000000-0000-4000-8000-000000000021'
    AND competencia_inicio <= '2027-01-01'
    AND (competencia_fim IS NULL
         OR competencia_fim >= '2027-01-01');

  SELECT categoria_id INTO categoria_janeiro
  FROM public.historico_categorias
  WHERE colaborador_id =
    '73000000-0000-4000-8000-000000000021'
    AND competencia_inicio <= '2027-01-01'
    AND (competencia_fim IS NULL
         OR competencia_fim >= '2027-01-01');

  SELECT categoria_id INTO categoria_fevereiro
  FROM public.historico_categorias
  WHERE colaborador_id =
    '73000000-0000-4000-8000-000000000021'
    AND competencia_inicio <= '2027-02-01'
    AND (competencia_fim IS NULL
         OR competencia_fim >= '2027-02-01');

  IF quantidade <> 1
     OR categoria_janeiro <> 1
     OR categoria_fevereiro <> 2
  THEN
    RAISE EXCEPTION 'Historico por competencia incorreto';
  END IF;
END $$;

-- Acesso de A: somente propria filial, nota e ajuste.
SET LOCAL ROLE authenticated;
SELECT set_config(
  'request.jwt.claim.sub',
  '73000000-0000-4000-8000-000000000001',
  true
);

DO $$
BEGIN
  IF (SELECT count(*) FROM public.notas_mensais) <> 1
     OR (SELECT count(*) FROM public.ajustes_notas) <> 1
     OR (SELECT count(*) FROM public.historico_categorias) <> 2
  THEN
    RAISE EXCEPTION 'RLS da filial A inconsistente';
  END IF;

  IF (
    SELECT nota_efetiva
    FROM public.notas_mensais_efetivas
  ) <> 90 THEN
    RAISE EXCEPTION 'Nota efetiva A incorreta';
  END IF;
END $$;

-- Acesso de B: somente sua nota, sem ajuste de A.
SELECT set_config(
  'request.jwt.claim.sub',
  '73000000-0000-4000-8000-000000000002',
  true
);

DO $$
BEGIN
  IF (SELECT count(*) FROM public.notas_mensais) <> 1
     OR (SELECT count(*) FROM public.ajustes_notas) <> 0
     OR (SELECT count(*) FROM public.historico_categorias) <> 1
  THEN
    RAISE EXCEPTION 'RLS da filial B inconsistente';
  END IF;

  IF (
    SELECT nota_efetiva
    FROM public.notas_mensais_efetivas
  ) <> 70 THEN
    RAISE EXCEPTION 'Nota efetiva B incorreta';
  END IF;
END $$;

-- Usuario inativo, usuario sem filial e JWT ausente.
SELECT set_config(
  'request.jwt.claim.sub',
  '73000000-0000-4000-8000-000000000003',
  true
);

DO $$
BEGIN
  IF (SELECT count(*) FROM public.notas_mensais) <> 0
     OR (SELECT count(*) FROM public.ajustes_notas) <> 0
     OR (SELECT count(*) FROM public.historico_categorias) <> 0
  THEN
    RAISE EXCEPTION 'Usuario inativo visualizou dados';
  END IF;
END $$;

SELECT set_config(
  'request.jwt.claim.sub',
  '73000000-0000-4000-8000-000000000004',
  true
);

DO $$
BEGIN
  IF (SELECT count(*) FROM public.notas_mensais) <> 0
     OR (SELECT count(*) FROM public.ajustes_notas) <> 0
     OR (SELECT count(*) FROM public.historico_categorias) <> 0
  THEN
    RAISE EXCEPTION 'Usuario sem filial visualizou dados';
  END IF;
END $$;

SELECT set_config('request.jwt.claim.sub','',true);

DO $$
BEGIN
  IF (SELECT count(*) FROM public.notas_mensais) <> 0
     OR (SELECT count(*) FROM public.ajustes_notas) <> 0
     OR (SELECT count(*) FROM public.historico_categorias) <> 0
  THEN
    RAISE EXCEPTION 'JWT ausente visualizou dados';
  END IF;
END $$;

RESET ROLE;

-- Nenhuma escrita direta de notas, ajustes ou historico.
DO $$
DECLARE
  tabela text;
  operacao text;
BEGIN
  FOREACH tabela IN ARRAY ARRAY[
    'notas_mensais',
    'ajustes_notas',
    'historico_categorias'
  ] LOOP
    FOREACH operacao IN ARRAY ARRAY[
      'INSERT','UPDATE','DELETE','TRUNCATE'
    ] LOOP
      IF has_table_privilege(
        'authenticated',
        'public.' || tabela,
        operacao
      ) THEN
        RAISE EXCEPTION
          'Privilegio indevido: %.%', tabela, operacao;
      END IF;
    END LOOP;
  END LOOP;
END $$;

ROLLBACK;
