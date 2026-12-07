"use strict";

const https = require("node:https");
const { isIPv4 } = require("node:net");

const {
  obterSessaoAuthPiloto,
} = require("./sessao-auth-piloto.cjs");

const HOST = "auth.excelencia-piloto.example";

function exigirAmbiente(env) {

  if (
    env.EXCELENCIA_NOTAS_AMBIENTE !== "piloto" ||
    env.EXCELENCIA_NOTAS_PILOTO_ENABLED !== "true" ||
    env.EXCELENCIA_AUTH_GUARD_ENABLED !== "true" ||
    env.EXCELENCIA_PILOTO_AUTH_HOST !== HOST ||
    env.EXCELENCIA_PILOTO_AUTH_PORT !== "8443" ||
    !isIPv4(env.EXCELENCIA_PILOTO_AUTH_IP || "") ||
    typeof env.EXCELENCIA_PILOTO_AUTH_CA !== "string" ||
    !env.EXCELENCIA_PILOTO_AUTH_CA.includes(
      "-----BEGIN CERTIFICATE-----"
    ) ||
    env.EXCELENCIA_PILOTO_AUTH_CA.includes("PRIVATE KEY") ||
    env.SUPABASE_URL ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    env.SUPABASE_PROJECT_REF ||
    env.DATABASE_URL ||
    env.CI ||
    env.GITHUB_ACTIONS ||
    env.GITHUB_RUN_ID ||
    env.EXCELENCIA_NOTAS_TESTE_FICTICIO ||
    env.EXCELENCIA_NOTAS_PERSISTENCIA_CI === "true" ||
    env.EXCELENCIA_NOTAS_CONFIRMACAO_CI === "true" ||
    env.NODE_TLS_REJECT_UNAUTHORIZED === "0"
  ) {
    throw new Error("Ambiente Auth nao autorizado.");
  }
}

function tokenValido(token) {

  return (
    typeof token === "string" &&
    token.length <= 8192 &&
    /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
      .test(token)
  );
}

function requisicao(env, finalidade, dados, token) {

  const rota = finalidade === "login"
    ? "/auth/v1/token?grant_type=password"
    : "/auth/v1/logout?scope=local";

  return new Promise((resolve, reject) => {

    const body = Buffer.from(JSON.stringify(dados));

    const headers = {
      Host: HOST,
      "Content-Type": "application/json",
      "Content-Length": body.length,
      Accept: "application/json",
      "Cache-Control": "no-store",
    };

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const req = https.request({
      hostname: env.EXCELENCIA_PILOTO_AUTH_IP,
      servername: HOST,
      port: 8443,
      path: rota,
      method: "POST",
      ca: env.EXCELENCIA_PILOTO_AUTH_CA,
      rejectUnauthorized: true,
      minVersion: "TLSv1.2",
      agent: false,
      headers,
    }, res => {

      const partes = [];
      let tamanho = 0;

      res.on("error", reject);

      res.on("data", p => {

        tamanho += p.length;

        if (tamanho > 65536) {
          req.destroy(
            new Error("Resposta Auth excedente.")
          );
          return;
        }

        partes.push(p);
      });

      res.on("end", () => {

        const status = res.statusCode;

        if (status >= 300 && status < 400) {
          reject(
            new Error("Redirecionamento Auth proibido.")
          );
          return;
        }

        try {
          const texto =
            Buffer.concat(partes).toString("utf8");

          resolve({
            status,
            dados: texto ? JSON.parse(texto) : null,
          });

        } catch {
          reject(
            new Error("Resposta Auth invalida.")
          );
        }
      });
    });

    const prazo = setTimeout(() => {
      req.destroy(
        new Error("Tempo limite Auth excedido.")
      );
    }, 10000);

    req.on("error", reject);

    req.on("close", () => clearTimeout(prazo));

    req.end(body);
  });
}

async function encerrarSessaoPiloto({
  env = process.env,
  accessToken,
}) {

  exigirAmbiente(env);

  if (!tokenValido(accessToken)) {
    return { encerrada: false };
  }

  const r = await requisicao(
    env, "logout", {}, accessToken
  );

  if (r.status === 401 || r.status === 403) {
    return { encerrada: false };
  }

  if (r.status !== 200 && r.status !== 204) {
    throw new Error("Logout Auth indisponivel.");
  }

  return { encerrada: true };
}

async function iniciarSessaoPiloto({
  env = process.env,
  email,
  senha,
}) {

  exigirAmbiente(env);

  if (
    typeof email !== "string" ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    typeof senha !== "string" ||
    senha.length === 0 ||
    senha.length > 1024
  ) {
    return null;
  }

  const r = await requisicao(
    env, "login",
    {
      email: email.trim().toLowerCase(),
      password: senha,
    }
  );

  if ([400, 401, 403, 422].includes(r.status)) {
    return null;
  }

  if (r.status === 429) {
    throw new Error("Limite Auth atingido.");
  }

  if (r.status !== 200) {
    throw new Error("Login Auth indisponivel.");
  }

  const accessToken = r.dados?.access_token;

  if (!tokenValido(accessToken)) {
    throw new Error("Resposta de login inconsistente.");
  }

  try {

    const sessao = await obterSessaoAuthPiloto({
      env,
      accessToken,
    });

    if (
      !sessao ||
      sessao.authUsuarioId !== r.dados?.user?.id ||
      sessao.expiraEm <= Date.now()
    ) {

      await encerrarSessaoPiloto({
        env,
        accessToken,
      });

      return null;
    }

    // O refresh token nao sera entregue ao navegador.
    // Esta versao utiliza sessao curta, sem renovacao.

    return Object.freeze({
      accessToken,
      usuarioId: sessao.usuarioId,
      authUsuarioId: sessao.authUsuarioId,
      sessaoId: sessao.sessaoId,
      expiraEm: sessao.expiraEm,
    });

  } catch {

    await encerrarSessaoPiloto({
      env,
      accessToken,
    }).catch(() => {});

    throw new Error("Falha ao validar login piloto.");
  }
}

module.exports = {
  iniciarSessaoPiloto,
  encerrarSessaoPiloto,
};
