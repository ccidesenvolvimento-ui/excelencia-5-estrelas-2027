"use strict";

const {
  createHmac,
  randomBytes,
} = require("node:crypto");

const { performance } = require("node:perf_hooks");

function criarLimitadorLogin({
  agora = () => performance.now(),
  limiteConta = 5,
  janelaConta = 300000,
  limiteGlobal = 60,
  janelaGlobal = 60000,
  maxContas = 1000,
} = {}) {

  for (const valor of [
    limiteConta,
    janelaConta,
    limiteGlobal,
    janelaGlobal,
    maxContas,
  ]) {
    if (!Number.isSafeInteger(valor) || valor <= 0) {
      throw new Error("Configuracao de limite invalida.");
    }
  }

  const chave = randomBytes(32);
  const contas = new Map();

  let global = null;

  function negar(ate, instante, motivo) {
    return Object.freeze({
      permitido: false,
      tentarNovamenteEm: Math.max(
        1,
        Math.ceil((ate - instante) / 1000)
      ),
      motivo,
    });
  }

  function verificar(email) {

    if (
      typeof email !== "string" ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
        email.trim()
      )
    ) {
      return Object.freeze({
        permitido: false,
        invalido: true,
      });
    }

    const instante = agora();

    if (!Number.isFinite(instante)) {
      throw new Error("Relogio invalido.");
    }

    if (!global || instante >= global.ate) {
      global = {
        total: 0,
        ate: instante + janelaGlobal,
      };
    }

    if (global.total >= limiteGlobal) {
      return negar(global.ate, instante, "global");
    }

    for (const [id, registro] of contas) {
      if (instante >= registro.ate) {
        contas.delete(id);
      }
    }

    const id = createHmac("sha256", chave)
      .update(email.trim().toLowerCase(), "utf8")
      .digest("hex");

    let registro = contas.get(id);

    if (registro && registro.total >= limiteConta) {
      return negar(registro.ate, instante, "conta");
    }

    if (!registro) {

      if (contas.size >= maxContas) {

        let primeiraExpiracao = Infinity;

        for (const item of contas.values()) {
          primeiraExpiracao = Math.min(
            primeiraExpiracao,
            item.ate
          );
        }

        return negar(
          primeiraExpiracao,
          instante,
          "capacidade"
        );
      }

      registro = {
        total: 0,
        ate: instante + janelaConta,
      };

      contas.set(id, registro);
    }

    // Reserva sincronamente antes da chamada Auth.
    // Evita que chamadas simultaneas ultrapassem o limite.
    registro.total += 1;
    global.total += 1;

    return Object.freeze({
      permitido: true,
    });
  }

  return Object.freeze({ verificar });
}

// Uma instancia por processo Node.
// Nenhum email ou senha permanece em texto puro.
const limitador = criarLimitadorLogin();

module.exports = {
  criarLimitadorLogin,
  verificarLimiteLoginPiloto: limitador.verificar,
};
