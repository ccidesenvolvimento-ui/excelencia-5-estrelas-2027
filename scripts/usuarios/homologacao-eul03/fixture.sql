-- EXCLUSIVO: fixture de laboratório novo, sem relação com dados operacionais.
-- O runner verifica a instância local e exige banco recém-criado.
CREATE SCHEMA excelencia_identidades_privado_piloto;
REVOKE ALL ON SCHEMA excelencia_identidades_privado_piloto FROM PUBLIC;
CREATE TABLE excelencia_identidades_privado_piloto.vinculos (
  emissor text NOT NULL,
  auth_usuario_id uuid NOT NULL,
  usuario_operacional_id uuid NOT NULL REFERENCES public.perfis(usuario_id),
  ativo boolean NOT NULL DEFAULT true,
  PRIMARY KEY(emissor, auth_usuario_id),
  UNIQUE(emissor, usuario_operacional_id)
);
ALTER TABLE excelencia_identidades_privado_piloto.vinculos ENABLE ROW LEVEL SECURITY;
ALTER TABLE excelencia_identidades_privado_piloto.vinculos FORCE ROW LEVEL SECURITY;
CREATE ROLE excelencia_identidade_resolvedor_piloto NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
CREATE FUNCTION excelencia_identidades_privado_piloto.resolver_identidade(p_emissor text,p_auth uuid)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT usuario_operacional_id FROM excelencia_identidades_privado_piloto.vinculos
  WHERE emissor=p_emissor AND auth_usuario_id=p_auth AND ativo
$$;
REVOKE ALL ON FUNCTION excelencia_identidades_privado_piloto.resolver_identidade(text,uuid) FROM PUBLIC;
GRANT USAGE ON SCHEMA excelencia_identidades_privado_piloto TO excelencia_identidade_resolvedor_piloto;
GRANT EXECUTE ON FUNCTION excelencia_identidades_privado_piloto.resolver_identidade(text,uuid) TO excelencia_identidade_resolvedor_piloto;
-- Contrato mínimo do leitor no piloto; apenas as tabelas necessárias para gestão de usuários.
CREATE ROLE excelencia_notas_leitor_piloto NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
GRANT USAGE ON SCHEMA public, auth TO excelencia_notas_leitor_piloto;
GRANT EXECUTE ON FUNCTION auth.uid(), public.usuario_ativo(), public.pode_ler_filial(uuid) TO excelencia_notas_leitor_piloto;
GRANT SELECT ON public.perfis,public.filiais_usuario,public.permissoes_usuario TO excelencia_notas_leitor_piloto;
ALTER POLICY perfil_proprio_ativo ON public.perfis TO authenticated,excelencia_notas_leitor_piloto;
ALTER POLICY permissoes_proprias_ativas ON public.permissoes_usuario TO authenticated,excelencia_notas_leitor_piloto;
ALTER POLICY filiais_proprias_ativas ON public.filiais_usuario TO authenticated,excelencia_notas_leitor_piloto;
ALTER TABLE auth.users ENABLE ROW LEVEL SECURITY;

INSERT INTO public.empresas(id,codigo,nome) VALUES ('91000000-0000-4000-8000-000000000001','FIC','Empresa Fictícia');
INSERT INTO public.filiais(id,empresa_id,codigo,nome,ativa)
SELECT ('92000000-0000-4000-8000-00000000000'||i)::uuid, '91000000-0000-4000-8000-000000000001', 'F'||i, 'Filial Fictícia '||i, i<>4
FROM generate_series(1,4) i;
INSERT INTO auth.users(id) SELECT ('93000000-0000-4000-8000-00000000000'||i)::uuid FROM generate_series(1,7) i;
INSERT INTO public.perfis(usuario_id,nome,administrador,ativo)
SELECT id, 'Usuário Fictício '||i, i IN (1,4,6), i<>5
FROM generate_series(1,7) i JOIN auth.users ON id=('93000000-0000-4000-8000-00000000000'||i)::uuid;
INSERT INTO public.filiais_usuario(usuario_id,filial_id)
SELECT ('93000000-0000-4000-8000-00000000000'||u)::uuid, ('92000000-0000-4000-8000-00000000000'||f)::uuid
FROM (VALUES (1,1),(1,2),(1,4),(2,1),(3,3),(4,1),(5,1),(6,1),(7,1)) v(u,f);
INSERT INTO public.permissoes_usuario VALUES
('93000000-0000-4000-8000-000000000001','Configurações:Visualizar'),
('93000000-0000-4000-8000-000000000001','Configurações:Editar'),
('93000000-0000-4000-8000-000000000001','Visão geral:Visualizar'),
('93000000-0000-4000-8000-000000000001','Ranking e relatórios:Visualizar'),
('93000000-0000-4000-8000-000000000001','Ranking e relatórios:Exportar'),
('93000000-0000-4000-8000-000000000001','importar:produtividade'),
('93000000-0000-4000-8000-000000000002','Visão geral:Visualizar'),
('93000000-0000-4000-8000-000000000003','Visão geral:Visualizar'),
('93000000-0000-4000-8000-000000000004','Configurações:Visualizar'),
('93000000-0000-4000-8000-000000000004','Configurações:Editar'),
('93000000-0000-4000-8000-000000000005','Visão geral:Visualizar'),
('93000000-0000-4000-8000-000000000006','Configurações:Visualizar'),
('93000000-0000-4000-8000-000000000007','Configurações:Editar');
INSERT INTO excelencia_identidades_privado_piloto.vinculos(emissor,auth_usuario_id,usuario_operacional_id)
SELECT 'excelencia-auth-piloto-20261204', ('94000000-0000-4000-8000-00000000000'||i)::uuid, ('93000000-0000-4000-8000-00000000000'||i)::uuid FROM generate_series(1,7) i;
