// O perfil do Instagram do lead sem site, lido UMA vez no ScrapeCreators (1 crédito) quando o lead entra no caminho sem site
// (coordenação, 25/11: o dono autorizou usar os créditos que já existem; compra NÃO autorizada). Roda só no daemon do Mac.
//
// A chave: `SCRAPECREATORS_API_KEY` do ambiente do daemon ou, sem ela, lida em tempo de execução do arquivo da last30days
// (`SCRAPECREATORS_ENV_ARQ`, padrão ~/.config/last30days/.env). Nunca vai a log, URL, git, banco ou VPS: só ao cabeçalho
// `x-api-key` da chamada. Os freios moram no BANCO (rota `sem-site`, 20270123): 1 busca por lead, 1 nova tentativa depois de
// erro, 100 reservas por dia e saldo mínimo de 500. Antes de reservar, o daemon consulta o saldo (grátis).
// Da resposta só saem as FRASES filtradas por código (`frasesDoPerfil` do dash); a resposta bruta não é gravada.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const API = "https://api.scrapecreators.com";
const TEMPO_MS = 30_000;

/** A chave, ou `null`. Do ambiente primeiro; depois a linha SCRAPECREATORS_API_KEY= do arquivo .env da last30days. */
export function chaveDoScrapeCreators(env = process.env, ler = (p) => readFileSync(p, "utf8")) {
  const doEnv = typeof env.SCRAPECREATORS_API_KEY === "string" ? env.SCRAPECREATORS_API_KEY.trim() : "";
  if (doEnv) return doEnv;
  const arq = env.SCRAPECREATORS_ENV_ARQ || join(homedir(), ".config", "last30days", ".env");
  let texto;
  try { texto = ler(arq); } catch { return null; }
  const m = /^\s*(?:export\s+)?SCRAPECREATORS_API_KEY\s*=\s*["']?([^"'\s#]+)["']?\s*$/m.exec(String(texto));
  return m ? m[1] : null;
}

async function pedir(fetchFn, caminho, chave) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TEMPO_MS);
  try {
    const r = await fetchFn(`${API}${caminho}`, { headers: { "x-api-key": chave, accept: "application/json" }, signal: ctl.signal });
    let corpo = null;
    try { corpo = await r.json(); } catch { corpo = null; }
    return { status: r.status, corpo };
  } finally {
    clearTimeout(t);
  }
}

/** O saldo de créditos (consulta grátis), ou `null` se não deu para medir. */
export async function saldoDoScrapeCreators(chave, fetchFn = fetch) {
  try {
    const r = await pedir(fetchFn, "/v1/credit-balance", chave);
    const n = r.corpo?.creditCount ?? r.corpo?.credits_remaining ?? r.corpo?.credits;
    return r.status === 200 && Number.isInteger(n) ? n : null;
  } catch {
    return null;
  }
}

/**
 * Um lead: consulta o saldo, reserva pela rota, chama o perfil (com 1 nova tentativa depois de erro, reservada de novo) e grava
 * as frases. Nunca lança: qualquer falha deixa o lead sem perfil e o laço segue com a bio. Devolve o resumo (sem a chave).
 * `aviso` sai quando o saldo está abaixo de 500: o runner o põe na resposta do pedido, para a coordenação ver no Hub.
 */
export async function enriquecerPerfil({ item, hub, frasesDoPerfil, env = process.env, fetchFn = fetch, ler, log = () => {} }) {
  const chave = chaveDoScrapeCreators(env, ler);
  if (!chave) return { estado: "sem_chave" };
  const saldo = await saldoDoScrapeCreators(chave, fetchFn);
  if (saldo === null) { log(`sem-site ${item.id}: perfil: saldo do ScrapeCreators não medido; sigo sem o perfil`); return { estado: "sem_saldo" }; }
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    let res;
    try { res = await hub.semSite(item.id, { acao: "perfil_reservar", saldo }); } catch { res = { status: 0 }; }
    const decisao = res.status === 200 ? res.corpo?.decisao : `http_${res.status}`;
    if (decisao === "saldo_baixo") {
      const aviso = `Aviso: o saldo do ScrapeCreators está em ${saldo} créditos (abaixo de 500); o enriquecimento pelo perfil parou.`;
      log(`sem-site ${item.id}: perfil: AVISO saldo ${saldo} abaixo de 500, enriquecimento parado`);
      return { estado: "saldo_baixo", saldo, aviso };
    }
    if (decisao !== "buscar" || typeof res.corpo?.handle !== "string") { log(`sem-site ${item.id}: perfil: ${decisao}`); return { estado: decisao ?? "erro" }; }
    const handle = res.corpo.handle;
    let r;
    try { r = await pedir(fetchFn, `/v1/instagram/profile?handle=${encodeURIComponent(handle)}`, chave); } catch (e) { r = { status: 0, erro: e?.name ?? "erro" }; }
    const creditos = Number.isInteger(r.corpo?.credits_charged) ? Math.min(2, Math.max(0, r.corpo.credits_charged)) : r.status === 200 ? 1 : 0;
    const depois = Number.isInteger(r.corpo?.credits_remaining) ? r.corpo.credits_remaining : null;
    const gravar = (corpo) => hub.semSite(item.id, { acao: "perfil_gravar", creditos, saldo: depois, ...corpo }).catch(() => ({ status: 0 }));
    if (r.status === 200 && r.corpo?.success !== false && r.corpo?.data?.user) {
      const frases = frasesDoPerfil(r.corpo, handle);
      const privado = r.corpo.data.user.is_private === true;
      const g = await gravar(privado ? { status: "sem_perfil" } : { status: "ok", frases });
      log(`sem-site ${item.id}: perfil: ${privado ? "privado" : `${frases.length} frases`} (${creditos} crédito, gravação HTTP ${g.status})`);
      return { estado: privado ? "sem_perfil" : "ok", frases: frases.length, creditos, saldo: depois };
    }
    // 404, ou 200 sem o usuário (o ScrapeCreators diz que não achou): o perfil não existe; encerra sem nova chamada.
    if (r.status === 404 || r.status === 200) {
      await gravar({ status: "sem_perfil" });
      log(`sem-site ${item.id}: perfil: não existe (HTTP ${r.status})`);
      return { estado: "sem_perfil", creditos };
    }
    await gravar({ status: "erro" });
    log(`sem-site ${item.id}: perfil: erro na chamada (HTTP ${r.status}), tentativa ${tentativa} de 2`);
    // Só repete o que pode passar na 2ª: tempo esgotado ou rede (0), limite (429) e erro do servidor (5xx). Chave recusada,
    // sem crédito ou proibido (401/402/403) não muda repetindo (revisão da Sonnet do c5b5d43e, M2).
    if (!(r.status === 0 || r.status === 429 || r.status >= 500)) return { estado: "erro", status: r.status };
  }
  return { estado: "falhou" };
}
