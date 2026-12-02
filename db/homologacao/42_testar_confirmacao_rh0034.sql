-- Exclusivamente PostgreSQL descartavel do GitHub Actions.
-- Todo dado e ficticio. Nenhuma transacao persistente.
BEGIN;

INSERT INTO auth.users(id) VALUES
('72000000-0000-4000-8000-000000000001');

INSERT INTO public.empresas(id,codigo,nome) VALUES
('72000000-0000-4000-8000-000000000010',
 'TESTE72','Empresa ficticia RH0034');

INSERT INTO public.filiais(
 id,empresa_id,codigo,nome,ativa
) VALUES
('72000000-0000-4000-8000-000000000011',
 '72000000-0000-4000-8000-000000000010',
 'A72','Filial ficticia A',true),
('72000000-0000-4000-8000-000000000012',
 '72000000-0000-4000-8000-000000000010',
 'B72','Filial ficticia B',true);

INSERT INTO public.perfis(
 usuario_id,nome,administrador,ativo
) VALUES (
 '72000000-0000-4000-8000-000000000001',
 'Administrador ficticio',true,true
);

INSERT INTO public.filiais_usuario(
 usuario_id,filial_id
) VALUES (
 '72000000-0000-4000-8000-000000000001',
 '72000000-0000-4000-8000-000000000011'
);

-- Pessoa existente em outra filial, invisivel pela RLS.
INSERT INTO public.colaboradores(
 empresa_id,filial_id,matricula,nome,funcao
) VALUES (
 '72000000-0000-4000-8000-000000000010',
 '72000000-0000-4000-8000-000000000012',
 'B01','PESSOA FICTICIA B','Motorista'
);

-- Decisao manual previamente aprovada na filial A.
INSERT INTO public.colaboradores(
 empresa_id,filial_id,matricula,nome,
 funcao,categoria_id,categorizacao_status,
 participa_programa
) VALUES (
 '72000000-0000-4000-8000-000000000010',
 '72000000-0000-4000-8000-000000000011',
 'M01','PESSOA MANUAL',
 'Motorista Truck',6,'manual',true
);

SET LOCAL ROLE authenticated;
SELECT set_config(
 'request.jwt.claim.sub',
 '72000000-0000-4000-8000-000000000001',
 true
);

DO $$
DECLARE
 r jsonb;
 lote jsonb;
BEGIN
 lote := jsonb_build_array(
   jsonb_build_object(
     'coligada','TESTE72','filial','A72',
     'chapa','A01','nome','PESSOA FICTICIA 1',
     'funcao','Motorista','secao','Teste',
     'situacao','ATIVO'
   ),
   jsonb_build_object(
     'coligada','TESTE72','filial','A72',
     'chapa','A02','nome','PESSOA FICTICIA 2',
     'funcao','Motorista','secao','Teste',
     'situacao','ATIVO'
   )
 );

 r := public.confirmar_importacao_rh0034(
   lote,'rh0034-ficticia.xlsx',repeat('a',64)
 );

 IF (r->>'inseridos')::int <> 2
    OR (r->>'atualizados')::int <> 0
    OR (r->>'gravacaoExecutada')::boolean IS NOT TRUE
 THEN
   RAISE EXCEPTION 'Inclusao RH0034 incorreta';
 END IF;

 IF (
   SELECT count(*) FROM public.colaboradores
   WHERE matricula IN ('A01','A02')
     AND categorizacao_status = 'pendente'
     AND participa_programa = false
 ) <> 2 THEN
   RAISE EXCEPTION 'Novos cadastros devem ficar pendentes';
 END IF;

 -- O mesmo arquivo nao pode ser confirmado novamente.
 BEGIN
   PERFORM public.confirmar_importacao_rh0034(
     lote,'repetido.xlsx',repeat('a',64)
   );
   RAISE EXCEPTION 'Arquivo repetido foi aceito';
 EXCEPTION
   WHEN unique_violation THEN NULL;
 END;

 -- Atualizacao legitima de cadastro existente.
 r := public.confirmar_importacao_rh0034(
   jsonb_build_array(
     jsonb_build_object(
       'coligada','TESTE72','filial','A72',
       'chapa','A01','nome','PESSOA ATUALIZADA',
       'funcao','Motorista','secao','Teste',
       'situacao','ATIVO'
     )
   ),
   'atualizacao.xlsx',repeat('b',64)
 );

 IF (r->>'atualizados')::int <> 1 THEN
   RAISE EXCEPTION 'Atualizacao RH0034 incorreta';
 END IF;

 -- Nao permitir matricula existente em outra filial.
 BEGIN
   PERFORM public.confirmar_importacao_rh0034(
     jsonb_build_array(
       jsonb_build_object(
         'coligada','TESTE72','filial','A72',
         'chapa','B01','nome','PESSOA INDEVIDA'
       )
     ),
     'filial-indevida.xlsx',repeat('c',64)
   );
   RAISE EXCEPTION 'Cadastro de outra filial foi alterado';
 EXCEPTION
   WHEN insufficient_privilege THEN NULL;
 END;

 -- Uma decisao manual nao pode ser substituida por funcao.
 BEGIN
   PERFORM public.confirmar_importacao_rh0034(
     jsonb_build_array(
       jsonb_build_object(
         'coligada','TESTE72','filial','A72',
         'chapa','M01','nome','PESSOA MANUAL',
         'funcao','Manobrista'
       )
     ),
     'manual.xlsx',repeat('d',64)
   );
   RAISE EXCEPTION 'Classificacao manual foi alterada';
 EXCEPTION
   WHEN check_violation THEN NULL;
 END;

 -- A duplicidade invalida toda a transacao.
 BEGIN
   PERFORM public.confirmar_importacao_rh0034(
     jsonb_build_array(
       jsonb_build_object(
         'coligada','TESTE72','filial','A72',
         'chapa','X01','nome','TESTE X'
       ),
       jsonb_build_object(
         'coligada','TESTE72','filial','A72',
         'chapa','X01','nome','TESTE X'
       )
     ),
     'duplicado.xlsx',repeat('e',64)
   );
   RAISE EXCEPTION 'Duplicidade foi aceita';
 EXCEPTION
   WHEN unique_violation THEN NULL;
 END;

 IF EXISTS (
   SELECT 1 FROM public.colaboradores
   WHERE matricula = 'X01'
 ) THEN
   RAISE EXCEPTION 'Rollback da duplicidade falhou';
 END IF;

 IF has_table_privilege(
   'authenticated',
   'public.colaboradores',
   'INSERT'
 ) THEN
   RAISE EXCEPTION 'Escrita direta indevidamente concedida';
 END IF;
END;
$$;

RESET ROLE;

DO $$
BEGIN
 IF (
   SELECT count(*) FROM public.importacoes
   WHERE tipo = 'rh0034'
     AND sha256 IN (repeat('a',64),repeat('b',64))
     AND estado = 'confirmada'
 ) <> 2 THEN
   RAISE EXCEPTION 'Historico de importacoes inconsistente';
 END IF;

 IF (
   SELECT count(*) FROM public.auditoria
   WHERE acao IN (
     'importacao_rh0034_inclusao',
     'importacao_rh0034_atualizacao'
   )
     AND usuario_id =
       '72000000-0000-4000-8000-000000000001'
 ) <> 3 THEN
   RAISE EXCEPTION 'Auditoria RH0034 inconsistente';
 END IF;

 IF (
   SELECT nome FROM public.colaboradores
   WHERE matricula = 'B01'
     AND empresa_id =
       '72000000-0000-4000-8000-000000000010'
 ) <> 'PESSOA FICTICIA B' THEN
   RAISE EXCEPTION 'Cadastro de outra filial foi alterado';
 END IF;
END;
$$;

ROLLBACK;
