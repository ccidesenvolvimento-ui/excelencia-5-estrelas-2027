import { NextRequest } from "next/server";

import {
  COOKIE_AUTH_PILOTO,
  obterContextoAuthPilotoServidor,
} from "@/lib/supabase/contexto-auth-piloto-servidor";

import {
  ambienteHttpAuthPilotoValido,
  origemPilotoValida,
  respostaAuthPiloto,
} from "@/lib/supabase/http-auth-piloto-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PERMISSOES = [
  "Visão geral:Visualizar",
  "Ranking e relatórios:Visualizar",
  "Ranking e relatórios:Exportar",
  "Pendências:Visualizar",
  "Pendências:Exportar",
  "Importações:Visualizar",
  "Importações:Importar",
  "importar:acidentes",
  "importar:advertencias",
  "importar:produtividade",
  "importar:dirigibilidade",
  "importar:jornada",
  "importar:treinamentos",
] as const;

type Cadastro = {
  nome: string;
  email: string;
  senha: string;
  filiais: string[];
  permissoes: string[];
};

function habilitado() {
  return (
    ambienteHttpAuthPilotoValido() &&
    process.env.EXCELENCIA_USUARIOS_HTTP_ENABLED === "true" &&
    process.env.EXCELENCIA_USUARIOS_PG_ENABLED === "true"
  );
}


function edicaoHabilitada() {
  return (
    habilitado() &&
    process.env.EXCELENCIA_USUARIOS_EDICAO_ENABLED === "true" &&
    Boolean(process.env.EXCELENCIA_USUARIOS_PG_PASSWORD)
  );
}

function criacaoHabilitada() {
  return (
    process.env.EXCELENCIA_USUARIOS_CRIACAO_ENABLED === "true" &&
    process.env.EXCELENCIA_USUARIOS_AUTH_ENABLED === "true" &&
    Boolean(process.env.EXCELENCIA_USUARIOS_AUTH_TOKEN) &&
    Boolean(process.env.EXCELENCIA_USUARIOS_PG_PASSWORD)
  );
}

async function contextoAdmin(
  request: NextRequest,
  editar = false
) {

  const contexto =
    await obterContextoAuthPilotoServidor(
      request.cookies.get(COOKIE_AUTH_PILOTO)?.value
    );

  if (
    !contexto ||
    contexto.administrador !== true ||
    contexto.filiais.length === 0 ||
    !contexto.permissoes.includes(
      "Configurações:Visualizar"
    ) ||
    (
      editar &&
      !contexto.permissoes.includes(
        "Configurações:Editar"
      )
    )
  ) {
    return null;
  }

  return contexto;

}

async function lerCadastro(
  request: NextRequest
): Promise<Cadastro | null> {

  const tipo = request.headers.get("content-type")
    ?.split(";")[0].trim().toLowerCase();

  if (tipo !== "application/json") return null;

  const leitor = request.body?.getReader();

  if (!leitor) return null;

  const partes: Uint8Array[] = [];

  let total = 0;

  try {

    while (true) {

      const parte = await leitor.read();

      if (parte.done) break;

      total += parte.value.byteLength;

      if (total > 16384) {
        await leitor.cancel();
        return null;
      }

      partes.push(parte.value);

    }

    const d = JSON.parse(
      Buffer.concat(partes).toString("utf8")
    );

    if (
      !d ||
      typeof d !== "object" ||
      Array.isArray(d) ||
      Object.keys(d).length !== 5 ||
      typeof d.nome !== "string" ||
      d.nome.trim().length < 3 ||
      d.nome.length > 120 ||
      typeof d.email !== "string" ||
      d.email.length > 254 ||
      typeof d.senha !== "string" ||
      d.senha.length < 12 ||
      Buffer.byteLength(d.senha, "utf8") > 72 ||
      !Array.isArray(d.filiais) ||
      d.filiais.length < 1 ||
      d.filiais.length > 200 ||
      !d.filiais.every(
        (f: unknown) =>
          typeof f === "string" && UUID.test(f)
      ) ||
      !Array.isArray(d.permissoes) ||
      d.permissoes.length < 1 ||
      d.permissoes.length > PERMISSOES.length ||
      !d.permissoes.every(
        (p: unknown) =>
          typeof p === "string" &&
          (PERMISSOES as readonly string[]).includes(p)
      )
    ) {
      return null;
    }

    const permissoes: string[] =
      [...new Set<string>(d.permissoes)];

    if (
      !permissoes.some(
        p => p.endsWith(":Visualizar")
      )
    ) {
      return null;
    }

    if (
      permissoes.some(p => p.startsWith("importar:")) &&
      (
        !permissoes.includes("Importações:Visualizar") ||
        !permissoes.includes("Importações:Importar")
      )
    ) {
      return null;
    }

    return {
      nome: d.nome.trim(),
      email: d.email.trim().toLowerCase(),
      senha: d.senha,
      filiais: [...new Set<string>(d.filiais)],
      permissoes
    };

  } catch {
    return null;
  } finally {
    leitor.releaseLock();
  }

}

export async function GET(request: NextRequest) {

  if (!habilitado()) {
    return respostaAuthPiloto(
      { erro: "Gestão de usuários indisponível." },
      503
    );
  }

  try {

    const contexto = await contextoAdmin(request);

    if (!contexto) {
      return respostaAuthPiloto(
        { erro: "Acesso administrativo necessário." },
        403
      );
    }

    const gateway = require(
      "../../../../../scripts/usuarios/gateway-usuarios-piloto.cjs"
    );

    const dados =
      await gateway.consultarUsuarios(contexto);

    const { obterAutorizacoesEdicao } = require(
      "../../../../../scripts/usuarios/autorizacao-edicao-usuario.cjs"
    );
    const autorizacoesEdicao = obterAutorizacoesEdicao(
      contexto, dados, edicaoHabilitada()
    );

    return respostaAuthPiloto({
      usuarios: dados.usuarios,
      filiais: dados.filiais,
      permissoesDisponiveis: PERMISSOES.filter(
      p => contexto.permissoes.includes(p)
    ),
      // A interface usa exclusivamente a capacidade individual por alvo.
      // O indicador global não concede autorização de edição.
      podeEditar: autorizacoesEdicao.length > 0,
      autorizacoesEdicao,

      podeCriar:
        contexto.permissoes.includes(
          "Configurações:Editar"
        ) &&
        criacaoHabilitada()
    });

  } catch {

    return respostaAuthPiloto(
      { erro: "Consulta administrativa indisponível." },
      503
    );

  }

}

export async function POST(request: NextRequest) {

  if (!habilitado() || !origemPilotoValida(request)) {
    return respostaAuthPiloto(
      { erro: "Operação não autorizada." },
      403
    );
  }

  try {

    const contexto = await contextoAdmin(request, true);

    if (!contexto) {
      return respostaAuthPiloto(
        { erro: "Acesso administrativo necessário." },
        403
      );
    }

    if (!criacaoHabilitada()) {
      return respostaAuthPiloto({
        erro: "Criação de contas ainda não habilitada."
      }, 503);
    }

    const cadastro = await lerCadastro(request);

    if (!cadastro) {
      return respostaAuthPiloto(
        { erro: "Dados de cadastro inválidos." },
        400
      );
    }

    const auth = require(
      "../../../../../scripts/usuarios/criar-conta-auth-piloto.cjs"
    );

    try {
      auth.validarCadastro(cadastro);
    } catch {
      return respostaAuthPiloto(
        { erro: "Nome, e-mail ou senha inválidos." },
        400
      );
    }

    const gateway = require(
      "../../../../../scripts/usuarios/gateway-usuarios-piloto.cjs"
    );

    const disponiveis =
      await gateway.consultarUsuarios(contexto);

    const ids = new Set(
      disponiveis.filiais.map(
        (f: { id: string }) => f.id
      )
    );

    if (
      cadastro.filiais.some(f => !ids.has(f)) ||
      cadastro.permissoes.some(
        p => !contexto.permissoes.includes(p)
      )
    ) {
      return respostaAuthPiloto(
        { erro: "Filial ou permissão não autorizada." },
        403
      );
    }


    const coordenador = require(
      "../../../../../scripts/usuarios/coordenador-usuarios-piloto.cjs"
    );

    try {
      const resultado = await coordenador.coordenarCadastro(
        contexto,
        cadastro,
        () => contextoAdmin(request, true)
      );

      return respostaAuthPiloto({
        criado: true,
        usuarioId: resultado.usuarioId,
        referencia: resultado.referencia
      }, 201);

    } catch (falha) {
      const e = falha as {
        code?: string;
        referencia?: string;
      };

      const duplicado = [
        "CADASTRO_JA_REGISTRADO",
        "CADASTRO_EM_ANDAMENTO"
      ].includes(e.code ?? "");

      const recusado =
        e.code === "AUTH_CADASTRO_RECUSADO";

      return respostaAuthPiloto({
        erro: duplicado
          ? "Cadastro já registrado ou em andamento."
          : recusado
          ? "Cadastro recusado. Solicite conferência."
          : "Cadastro não confirmado. Não repita antes da conciliação.",
        referencia: e.referencia
      }, duplicado ? 409 : recusado ? 422 : 503);
    }


  } catch {

    return respostaAuthPiloto(
      { erro: "Serviço administrativo indisponível." },
      503
    );

  }

}


export async function PATCH(request: NextRequest) {

  if (!habilitado() || !origemPilotoValida(request)) {

    return respostaAuthPiloto(
      { erro: "Operação não autorizada." },
      403
    );

  }

  try {

    const contexto = await contextoAdmin(request, true);

    if (!contexto) {

      return respostaAuthPiloto(
        { erro: "Acesso administrativo necessário." },
        403
      );

    }

    if (!edicaoHabilitada()) {

      return respostaAuthPiloto(
        { erro: "Edição de usuários indisponível." },
        503
      );

    }

    const tipo = request.headers.get("content-type")
      ?.split(";")[0].trim().toLowerCase();

    if (tipo !== "application/json") {

      return respostaAuthPiloto(
        { erro: "Formato inválido." },
        400
      );

    }

    const leitor = request.body?.getReader();

    if (!leitor) {

      return respostaAuthPiloto(
        { erro: "Dados de edição ausentes." },
        400
      );

    }

    const partes: Uint8Array[] = [];
    let total = 0;
    let entrada: unknown;

    try {

      while (true) {

        const parte = await leitor.read();

        if (parte.done) break;

        total += parte.value.byteLength;

        if (total > 32768) {

          await leitor.cancel();

          return respostaAuthPiloto(
            { erro: "Dados de edição excedem o limite." },
            413
          );

        }

        partes.push(parte.value);

      }

      entrada = JSON.parse(
        Buffer.concat(partes).toString("utf8")
      );

    } catch {

      return respostaAuthPiloto(
        { erro: "Dados de edição inválidos." },
        400
      );

    } finally {

      leitor.releaseLock();

    }

    const { validarEdicao } = require(
      "../../../../../scripts/usuarios/validar-edicao-usuario.cjs"
    );

    const dados = validarEdicao(entrada);

    if (!dados) {

      return respostaAuthPiloto(
        { erro: "Dados de edição inválidos." },
        400
      );

    }

    if (dados.usuarioId === contexto.usuarioId.toLowerCase()) {

      return respostaAuthPiloto(
        { erro: "Autoedição administrativa não autorizada." },
        403
      );

    }

    const gateway = require(
      "../../../../../scripts/usuarios/gateway-usuarios-piloto.cjs"
    );

    // Revalida a sessao imediatamente antes da escrita.
    const contextoAtual = await contextoAdmin(request, true);

    if (
      !contextoAtual ||
      contextoAtual.usuarioId !== contexto.usuarioId
    ) {

      return respostaAuthPiloto(
        { erro: "Autorização administrativa revogada." },
        403
      );

    }

    const { autorizarEdicao } = require(
      "../../../../../scripts/usuarios/autorizacao-edicao-usuario.cjs"
    );

    // Nunca aceita uma capacidade enviada pelo navegador. Consulta novamente
    // o escopo efetivo; a função SQL revalida de forma transacional.
    const escopoAtual = await gateway.consultarUsuarios(contextoAtual);
    if (!autorizarEdicao(contextoAtual, escopoAtual, dados, edicaoHabilitada())) {
      return respostaAuthPiloto(
        { erro: "Edição individual não autorizada." },
        403
      );
    }

    const resultado = await gateway.editarUsuario(
      contextoAtual,
      dados,
      async () => {
        const final = await contextoAdmin(request, true);
        return Boolean(final &&
          final.usuarioId === contextoAtual.usuarioId &&
          dados.filiais.every((f: string) => final.filiais.includes(f)) &&
          dados.permissoes.every((p: string) => final.permissoes.includes(p)));
      }
    );

    return respostaAuthPiloto(resultado, 200);

  } catch (falha) {

    const codigo = (falha as { code?: string }).code;

    if (codigo === "PG_EDICAO_CONFLITO") {

      return respostaAuthPiloto(
        {
          erro: "O usuário foi alterado. Atualize a listagem antes de editar novamente."
        },
        409
      );

    }

    if (
      codigo === "PG_NAO_AUTORIZADO" ||
      codigo === "ADMINISTRACAO_NAO_AUTORIZADA"
    ) {

      return respostaAuthPiloto(
        { erro: "Edição não autorizada." },
        403
      );

    }

    if (codigo === "PG_CADASTRO_INVALIDO") {

      return respostaAuthPiloto(
        { erro: "Dados de edição inválidos." },
        400
      );

    }

    if (codigo === "PG_RESULTADO_INCERTO") {

      return respostaAuthPiloto(
        {
          erro: "Resultado não confirmado. Consulte o usuário antes de repetir a edição."
        },
        503
      );

    }

    return respostaAuthPiloto(
      { erro: "Edição de usuário indisponível." },
      503
    );

  }

}
