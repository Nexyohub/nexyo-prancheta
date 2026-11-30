// N Pranchetas em paralelo no daemon do Mac, com recuo no limite da assinatura (Etapa 2, 24/11).
//
// `PRANCHETA_PARALELO` (padrão 1, teto 4) é quantos pedidos da Prancheta rodam ao mesmo tempo. Toda chamada de IA da
// Prancheta passa por `controle.envolver(ia)`: se o `claude -p` responde limite (429, "rate limit", "usage limit"), o N
// cai 1 (mínimo 1), o daemon espera (30 s, 60 s, 120 s... até 10 min) e tenta a mesma chamada de novo; cada recuo vai ao
// log. Ciclo sem recuo devolve o N aos poucos (`recuperar`), até o configurado. O N certo para esta assinatura se mede
// com `agentes/medir-paralelo.mjs` (não roda sozinho).

export const PARALELO_PADRAO = 1;
export const PARALELO_TETO = 4;

/** O N do ambiente: inteiro de 1 a 4; qualquer outra coisa vira o padrão (1). */
export function paraleloDoEnv(env = process.env) {
  const n = Number.parseInt(String(env.PRANCHETA_PARALELO ?? ""), 10);
  if (!Number.isFinite(n) || n < 1) return PARALELO_PADRAO;
  return Math.min(n, PARALELO_TETO);
}

/** O erro é o limite da assinatura (ou da API)? Pela mensagem: 429, "rate limit" ou "usage limit". */
export function ehLimite(e) {
  const m = String(e?.message ?? e ?? "");
  return /\b429\b|rate[\s_-]?limit|usage limit|limite de uso/i.test(m);
}

const esperaPadrao = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * O controle compartilhado do paralelo: `n` (o N de agora), `recuar` (N - 1 e espera), `envolver` (a IA com recuo e nova
 * tentativa no limite) e `recuperar` (N + 1, até o configurado).
 */
export function criarControle({ n = PARALELO_PADRAO, log = () => {}, esperar = esperaPadrao, esperaBaseMs = 30_000, tetoEsperaMs = 600_000, tentativas = 4 } = {}) {
  const maximo = Math.max(1, n);
  let recuosSeguidos = 0;
  const controle = {
    n: maximo,
    recuos: 0,
    async recuar(motivo) {
      const antes = controle.n;
      controle.n = Math.max(1, controle.n - 1);
      const ms = Math.min(tetoEsperaMs, esperaBaseMs * 2 ** recuosSeguidos);
      recuosSeguidos += 1;
      controle.recuos += 1;
      log(`limite da assinatura (${String(motivo).replace(/\s+/g, " ").slice(0, 80)}): paralelo ${antes} → ${controle.n}; espera ${Math.round(ms / 1000)} s`);
      await esperar(ms);
    },
    recuperar() {
      recuosSeguidos = 0;
      if (controle.n < maximo) controle.n += 1;
    },
    envolver(ia) {
      return async (prompt) => {
        for (let t = 1; ; t += 1) {
          try {
            const r = await ia(prompt);
            recuosSeguidos = 0;
            return r;
          } catch (e) {
            if (!ehLimite(e) || t >= tentativas) throw e;
            await controle.recuar(e?.message ?? e);
          }
        }
      };
    },
  };
  return controle;
}

/**
 * Roda `fn` em cada item com no máximo `controle.n` ao mesmo tempo. O N é lido a cada vaga: se cair no meio (recuo),
 * tarefa nova só começa quando as ativas cabem no N novo. Erro de uma tarefa não derruba as outras (vai no resultado).
 */
export function rodarEmParalelo(itens, controle, fn) {
  return new Promise((resolve) => {
    const resultados = new Array(itens.length);
    let proximo = 0, ativos = 0, feitos = 0;
    if (itens.length === 0) return resolve(resultados);
    const encher = () => {
      while (proximo < itens.length && ativos < Math.max(1, controle.n)) {
        const i = proximo++;
        ativos += 1;
        Promise.resolve()
          .then(() => fn(itens[i], i))
          .then((v) => { resultados[i] = { ok: true, valor: v }; }, (e) => { resultados[i] = { ok: false, erro: e }; })
          .finally(() => {
            ativos -= 1;
            feitos += 1;
            if (feitos === itens.length) resolve(resultados);
            else encher();
          });
      }
    };
    encher();
  });
}
