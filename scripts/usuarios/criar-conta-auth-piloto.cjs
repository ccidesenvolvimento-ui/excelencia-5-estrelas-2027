"use strict";

const https = require("node:https");
const net = require("node:net");

function erro(codigo) {
  return Object.assign(
    new Error(codigo),
    { code: codigo }
  );
}

function validarCadastro(dados) {

  if (!dados || typeof dados !== "object") {
    throw erro("CADASTRO_INVALIDO");
  }

  const nome = typeof dados.nome === "string"
    ? dados.nome.trim() : "";

  const email = typeof dados.email === "string"
    ? dados.email.trim().toLowerCase() : "";

  const senha = dados.senha;

  if (
    nome.length < 3 ||
    nome.length > 120 ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    typeof senha !== "string" ||
    senha.length < 12 ||
    Buffer.byteLength(senha, "utf8") > 72 ||
    !/[A-Z]/.test(senha) ||
    !/[a-z]/.test(senha) ||
    !/[0-9]/.test(senha) ||
    !/[^A-Za-z0-9]/.test(senha)
  ) {
    throw erro("CADASTRO_INVALIDO");
  }

  return { nome, email, senha };

}

function validarAmbiente(env) {

  if (
    env.EXCELENCIA_NOTAS_AMBIENTE !== "piloto" ||
    env.EXCELENCIA_NOTAS_PILOTO_ENABLED !== "true" ||
    env.EXCELENCIA_AUTH_GUARD_ENABLED !== "true" ||
    env.EXCELENCIA_USUARIOS_AUTH_ENABLED !== "true" ||
    env.EXCELENCIA_PILOTO_AUTH_HOST !==
      "auth.excelencia-piloto.example" ||
    env.EXCELENCIA_PILOTO_AUTH_PORT !== "8443" ||
    !net.isIP(env.EXCELENCIA_PILOTO_AUTH_IP || "") ||
    env.EXCELENCIA_USUARIOS_AUTH_ADMIN_IP !== "192.168.16.5" ||
    env.EXCELENCIA_USUARIOS_AUTH_ADMIN_PORT !== "8444" ||
    !env.EXCELENCIA_PILOTO_AUTH_CA ||
    env.SUPABASE_URL ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    env.DATABASE_URL ||
    env.CI ||
    env.GITHUB_ACTIONS ||
    env.NODE_TLS_REJECT_UNAUTHORIZED === "0"
  ) {
    throw erro("AMBIENTE_NAO_AUTORIZADO");
  }

}

function interpretarResposta(status, dados, email) {

  if (status === 200 || status === 201) {

    if (
      dados &&
      typeof dados.id === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
        .test(dados.id) &&
      typeof dados.email === "string" &&
      dados.email.toLowerCase() === email &&
      dados.role === "authenticated"
    ) {
      return {
        authUsuarioId: dados.id,
        email
      };
    }

    throw erro("AUTH_RESULTADO_INCERTO");

  }

  if (
    status === 422 &&
    ["email_exists", "user_already_exists"]
      .includes(dados?.error_code || dados?.code)
  ) {
    throw erro("AUTH_EMAIL_EXISTENTE");
  }

  if (status === 401 || status === 403) {
    throw erro("AUTH_NAO_AUTORIZADO");
  }

  if (status === 400 || status === 422) {
    throw erro("AUTH_CADASTRO_RECUSADO");
  }

  throw erro("AUTH_RESULTADO_INCERTO");

}

async function criarContaAuthPiloto(
  entrada,
  env = process.env
) {

  validarAmbiente(env);

  const cadastro = validarCadastro(entrada);

  const token = env.EXCELENCIA_USUARIOS_AUTH_TOKEN;

  if (!token || token.length > 4096) {
    throw erro("AUTH_CREDENCIAL_INDISPONIVEL");
  }

  const corpo = Buffer.from(JSON.stringify({
    email: cadastro.email,
    password: cadastro.senha,
    email_confirm: true,
    user_metadata: {
      nome: cadastro.nome
    }
  }));

  return new Promise((resolve, reject) => {

    let timer;

    const req = https.request({
      hostname: env.EXCELENCIA_USUARIOS_AUTH_ADMIN_IP,
      port: 8444,
      servername: env.EXCELENCIA_PILOTO_AUTH_HOST,
      path: "/auth/v1/admin/users",
      method: "POST",
      ca: env.EXCELENCIA_PILOTO_AUTH_CA,
      rejectUnauthorized: true,
      agent: false,
      headers: {
        Host: env.EXCELENCIA_PILOTO_AUTH_HOST,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "Content-Length": corpo.length
      }
    }, res => {

      const partes = [];
      let total = 0;

      res.on("data", parte => {

        total += parte.length;

        if (total > 65536) {
          req.destroy();
          reject(erro("AUTH_RESULTADO_INCERTO"));
          return;
        }

        partes.push(parte);

      });

      res.on("error", () => {
        reject(erro("AUTH_RESULTADO_INCERTO"));
      });

      res.on("aborted", () => {
        reject(erro("AUTH_RESULTADO_INCERTO"));
      });

      res.on("end", () => {

        clearTimeout(timer);

        try {

          const dados = JSON.parse(
            Buffer.concat(partes).toString("utf8")
          );

          resolve(interpretarResposta(
            res.statusCode,
            dados,
            cadastro.email
          ));

        } catch (e) {

          reject(
            e.code
              ? e
              : erro("AUTH_RESULTADO_INCERTO")
          );

        }

      });

    });

    timer = setTimeout(() => {
      req.destroy();
      reject(erro("AUTH_RESULTADO_INCERTO"));
    }, 10000);

    req.on("error", () => {
      clearTimeout(timer);
      reject(erro("AUTH_RESULTADO_INCERTO"));
    });

    req.on("close", () => {
      clearTimeout(timer);
    });

    req.end(corpo, () => corpo.fill(0));

  });

}

module.exports = {
  validarCadastro,
  validarAmbiente,
  interpretarResposta,
  criarContaAuthPiloto
};
