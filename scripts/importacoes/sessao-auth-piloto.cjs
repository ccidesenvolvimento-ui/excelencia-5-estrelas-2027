"use strict";

const https = require("node:https");
const { isIPv4 } = require("node:net");

const {
  resolverIdentidadePiloto,
} = require("./resolver-identidade-piloto.cjs");

const HOST = "auth.excelencia-piloto.example";

const EMISSOR =
  "https://auth.excelencia-piloto.example/auth/v1";

const UUID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function validarAmbiente(env) {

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
    env.CI ||
    env.GITHUB_ACTIONS ||
    env.GITHUB_RUN_ID ||
    env.EXCELENCIA_NOTAS_TESTE_FICTICIO ||
    env.EXCELENCIA_NOTAS_PERSISTENCIA_CI === "true" ||
    env.EXCELENCIA_NOTAS_CONFIRMACAO_CI === "true" ||
    env.SUPABASE_URL ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    env.SUPABASE_PROJECT_REF ||
    env.DATABASE_URL ||
    env.NODE_TLS_REJECT_UNAUTHORIZED === "0"
  ) {
    throw new Error("Ambiente Auth nao autorizado.");
  }
}

function consultarUsuario(env, token) {

  return new Promise((resolve, reject) => {

    const req = https.request({
      hostname: env.EXCELENCIA_PILOTO_AUTH_IP,
      port: 8443,
      servername: HOST,
      path: "/auth/v1/user",
      method: "GET",
      ca: env.EXCELENCIA_PILOTO_AUTH_CA,
      rejectUnauthorized: true,
      minVersion: "TLSv1.2",
      agent: false,

      headers: {
        Host: HOST,
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        "Cache-Control": "no-store",
      },

    }, res => {

      const partes = [];
      let tamanho = 0;

      res.on("error", reject);

      res.on("data", parte => {

        tamanho += parte.length;

        if (tamanho > 65536) {
          req.destroy(
            new Error("Resposta Auth excedente.")
          );
          return;
        }

        partes.push(parte);
      });

      res.on("end", () => {

        if (res.statusCode === 401 ||
            res.statusCode === 403) {
          resolve(null);
          return;
        }

        if (res.statusCode !== 200) {
          reject(
            new Error("Servico Auth indisponivel.")
          );
          return;
        }

        try {
          resolve(JSON.parse(
            Buffer.concat(partes).toString("utf8")
          ));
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

    req.end();
  });
}

async function obterSessaoAuthPiloto({
  env = process.env,
  accessToken,
}) {

  validarAmbiente(env);

  if (
    typeof accessToken !== "string" ||
    accessToken.length > 8192 ||
    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
      .test(accessToken)
  ) {
    return null;
  }

  // O token somente sera interpretado depois
  // da verificacao remota pelo GoTrue.

  const usuario = await consultarUsuario(
    env, accessToken
  );

  if (
    !usuario ||
    typeof usuario.id !== "string" ||
    !UUID.test(usuario.id) ||
    usuario.role !== "authenticated" ||
    usuario.is_anonymous !== false ||
    !usuario.email_confirmed_at
  ) {
    return null;
  }

  let claims;

  try {
    claims = JSON.parse(
      Buffer.from(
        accessToken.split(".")[1],
        "base64url"
      ).toString("utf8")
    );
  } catch {
    return null;
  }

  const agora = Math.floor(Date.now() / 1000);

  if (
    !claims ||
    claims.iss !== EMISSOR ||
    claims.aud !== "authenticated" ||
    claims.role !== "authenticated" ||
    claims.sub !== usuario.id ||
    claims.is_anonymous !== false ||
    typeof claims.session_id !== "string" ||
    !UUID.test(claims.session_id) ||
    !Number.isSafeInteger(claims.iat) ||
    !Number.isSafeInteger(claims.exp) ||
    claims.iat > agora + 5 ||
    claims.exp <= agora ||
    claims.exp <= claims.iat ||
    claims.exp - claims.iat > 900 ||
    (
      claims.nbf !== undefined &&
      (
        !Number.isSafeInteger(claims.nbf) ||
        claims.nbf > agora
      )
    )
  ) {
    return null;
  }

  const usuarioId = await resolverIdentidadePiloto({
    env,
    authUsuarioId: usuario.id,
  });

  if (!usuarioId) {
    return null;
  }

  return Object.freeze({
    usuarioId,
    authUsuarioId: usuario.id,
    sessaoId: claims.session_id,
    expiraEm: claims.exp * 1000,
  });
}

module.exports = {
  obterSessaoAuthPiloto,
};
