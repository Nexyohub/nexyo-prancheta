// As páginas do lead SEM SITE (/presenca e /links) na direção de design por IA, rodadas pelo daemon do Mac. O daemon
// reconhece o pedido `pecas_sem_site_do_pacote` do papel producao-sites e chama `rodarSemSite` em vez do `claude -p` com
// MCP: o laço (até 3 tentativas, no máximo 6 chamadas de IA por lead) é código TS do dash (`lib/pacotes/sem-site.daemon.tsx`),
// empacotado aqui com o esbuild do próprio dash e importado, como `prancheta-site.mjs` faz com o site. A IA é
// `iaPelaAssinatura` (claude -p na assinatura, sem ferramentas). Caminho PRÓPRIO: rota `sem-site` do Hub, sem a Prancheta do site.
//
// O resultado sai pela rota `sem-site` (a rota confere tudo de novo e grava): `aprovado` com as peças e a direção, ou
// `refazer` com o motivo (esgotou as 3 tentativas, ou erro de infraestrutura). Nunca um visual sem aprovação.
// Laço AUTOMÁTICO (20270124, dono 25/11: "sem interação humana"): `refazer` não vai a humano. O banco devolve o pacote à fila
// com o histórico dos motivos, que a IA recebe no ciclo seguinte; sem material (perfil já lido) ou 5 ciclos, o lead é pulado.
import { readFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { enriquecerPerfil } from "./perfil-instagram.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
export const DASH = join(AQUI, "..", "nexyo-financeiro");
const ENTRADA_TS = join(DASH, "lib", "pacotes", "sem-site.daemon.tsx");
const CSS = join(DASH, "app", "p", "[token]", "_pacote", "pacote.css");

export const TIPO_SEM_SITE = "pecas_sem_site_do_pacote";
/** O pedido que este runner atende (o resto segue no `claude -p`). */
export const ehPedidoSemSite = (item) => item?.papel === "producao-sites" && item?.contexto?.tipo === TIPO_SEM_SITE;

let moduloEmCache = null;
/** Empacota `sem-site.daemon.tsx` (paths `@/`, JSX, JSON) num .mjs no cache do dash e importa. Uma vez por processo. */
export async function carregarSemSite() {
  if (moduloEmCache) return moduloEmCache;
  const exigir = createRequire(join(DASH, "package.json"));
  const esbuild = exigir("esbuild");
  const saida = join(DASH, "node_modules", ".cache", "sem-site", `sem-site-${process.pid}.mjs`);
  mkdirSync(dirname(saida), { recursive: true });
  await esbuild.build({
    entryPoints: [ENTRADA_TS], outfile: saida, bundle: true, platform: "node", format: "esm", target: "node20",
    jsx: "automatic", tsconfig: join(DASH, "tsconfig.json"), packages: "external", logLevel: "silent",
    loader: { ".css": "empty" },
  });
  moduloEmCache = await import(pathToFileURL(saida).href);
  return moduloEmCache;
}

let avisouRotaAusente = false;
/**
 * A rota `sem-site` existe no Hub? O registro dela depende da F2 (LIGACAO.md, passos A e B). O daemon SONDA antes de assumir o
 * pedido: 404 = não registrada, então o pedido fica pendente (não queima tentativa, não vira `refazer`) e o aviso sai UMA vez
 * por processo. Qualquer outra resposta (200, 400, 401…) quer dizer que o endpoint existe; erro de rede também não assume.
 */
export async function semSiteDisponivel(hub, log = () => {}) {
  let r;
  try {
    r = await hub.semSite("00000000-0000-4000-8000-000000000000", { acao: "sondar" });
  } catch {
    return false;
  }
  if (r.status === 404) {
    if (!avisouRotaAusente) { avisouRotaAusente = true; log("sem-site: a rota /daemon/sem-site ainda não existe no Hub (404); os pedidos sem site ficam pendentes até o registro"); }
    return false;
  }
  avisouRotaAusente = false;
  return true;
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
/**
 * Grava pela rota com re-tentativa SÓ da gravação (o laço de IA já terminou: repetir aqui não queima tentativa). Repete em
 * erro de rede e em 5xx (a rota devolve 503 "tentar_de_novo" para deadlock 40P01 do banco); o `salvar` do banco é
 * idempotente, então repetir é seguro. Um 409 depois de uma repetição quer dizer que a gravação anterior já valeu.
 */
export async function gravarComRetry(gravar, { tentativas = 3, esperaMs = 500, log = () => {} } = {}) {
  let g = { status: 0 };
  for (let i = 0; i < tentativas; i++) {
    if (i > 0) { log(`sem-site: repetindo a gravação (${i + 1}/${tentativas}, último HTTP ${g.status})`); await dormir(esperaMs * i); }
    try { g = await gravar(); } catch { g = { status: 0 }; }
    if (g.status === 409 && i > 0) return { status: 200, corpo: { ok: true }, jaGravado: true };
    if (g.status !== 0 && g.status < 500) return g;
  }
  return g;
}

const corta = (t, n) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** O perfil já foi lido de verdade (ou não existe): só então "material insuficiente" pula o lead. */
const PERFIL_DEFINITIVO = new Set(["ok", "sem_perfil", "falhou"]);

/**
 * Um pedido: lê as peças pela rota `sem-site`, roda o laço, grava e responde o pedido. Erro de infraestrutura (bundle,
 * leitura, exceção, rota que reprovou a direção): grava `refazer` com o motivo, e o banco devolve o pacote à fila para um
 * ciclo novo (nunca `pronto` sem a IA, nunca a humano). Devolve o resumo (para o teste e o log).
 */
export async function rodarSemSite({ item, hub, log = () => {}, carregar = carregarSemSite, ia, css, esperaMs = 500, env = process.env, enriquecer = enriquecerPerfil, fetchFn }) {
  const gravar = (corpo) => gravarComRetry(() => hub.semSite(item.id, { acao: "salvar", ...corpo }), { esperaMs, log });
  // O contador de tentativas de IA mora no BANCO: cada tentativa é registrada (`tentar`) ANTES da chamada de IA. Se o registro
  // não passa, a IA não roda: `teto` (409: as 3 já foram gastas, por rodadas que caíram) grava `refazer`; qualquer outra
  // falha do registro deixa o pedido como está (sem gravar nem responder), e o gatilho do banco o devolve à fila.
  let registro = null, gastasDoBanco = null;
  const antes = async () => {
    let t;
    try { t = await hub.semSite(item.id, { acao: "tentar" }); } catch { t = { status: 0 }; }
    if (t.status === 200 && t.corpo?.ok) { gastasDoBanco = Number(t.corpo.gastas) || gastasDoBanco; return; }
    registro = t.status === 409 && t.corpo?.codigo === "teto" ? "teto" : "falhou";
    throw Object.assign(new Error(registro === "teto" ? "teto de tentativas de IA no banco" : `registro da tentativa falhou (HTTP ${t.status})`), { teto: registro === "teto" });
  };
  let resumo;
  let aviso = null;
  try {
    let lido = await hub.semSite(item.id, { acao: "ler" });
    // Só o "não aguarda" explícito da rota encerra o pedido sem gravar. Qualquer outra resposta (404 da rota ainda não
    // registrada, 500, 502, 409 sem o código) é erro: cai no catch, que grava `refazer` e o banco abre um ciclo novo.
    if (lido.status === 409 && lido.corpo?.codigo === "nao_aguarda") {
      log(`sem-site ${item.id}: pacote não aguarda`);
      await hub.responder(item.id, "A direção das páginas sem site não rodou: o pacote já não aguardava.");
      return { estado: "nao_aguarda" };
    }
    if (lido.status === 404) {
      // a rota sumiu depois da sondagem: não grava `refazer` (não queima tentativa) nem responde; o pedido segue o caminho do órfão
      if (!avisouRotaAusente) { avisouRotaAusente = true; log(`sem-site ${item.id}: rota /daemon/sem-site ausente (404), nada gravado`); }
      return { estado: "rota_ausente" };
    }
    if (lido.status !== 200 || !lido.corpo?.entrada) throw new Error(`leitura das peças falhou (HTTP ${lido.status})`);
    const m = await carregar();
    // O perfil do Instagram (20270123): quando o lead NUNCA foi buscado (`perfilStatus` null; `undefined` = Hub sem a
    // migração) ou a linha ainda está `reservado` (busca anterior com erro, ou em voo): o banco decide se cabe a 2ª tentativa
    // (`em_andamento`, `ja_tem` ou `buscar`). Freios no banco; qualquer falha segue sem o perfil, com a bio.
    let enriquecido = null;
    if ((lido.corpo.entrada.perfilStatus === null || lido.corpo.entrada.perfilStatus === "reservado") && typeof m.frasesDoPerfil === "function") {
      await hub.progresso(item.id, "Lendo o perfil do Instagram do lead").catch(() => {});
      let e = null;
      try { e = await enriquecer({ item, hub, frasesDoPerfil: m.frasesDoPerfil, env, log, ...(fetchFn ? { fetchFn } : {}) }); } catch { e = null; }
      enriquecido = e?.estado ?? null;
      if (e?.aviso) {
        aviso = e.aviso;
        // o `refazer` fecha o pedido no banco (a resposta dá 409): o aviso também vai ao progresso, que fica no pedido
        await hub.progresso(item.id, aviso).catch(() => {});
      }
      if (e?.estado === "ok") {
        const relido = await hub.semSite(item.id, { acao: "ler" });
        if (relido.status === 200 && relido.corpo?.entrada) lido = relido;
      }
    }
    await hub.progresso(item.id, "Direção de design das páginas do lead sem site").catch(() => {});
    const r = await m.pranchetaSemSite(lido.corpo.entrada, { ia: ia ?? m.iaPelaAssinatura, css: css ?? readFileSync(CSS, "utf8"), antes });
    // "Sem material" só pula o lead quando o perfil já foi lido (ou não existe). Com a leitura ainda pendente (sem chave, teto
    // do dia, saldo, erro), o motivo ganha um prefixo que o banco NÃO classifica como sem_material: o ciclo seguinte tenta de novo.
    const perfilDefinitivo = PERFIL_DEFINITIVO.has(lido.corpo.entrada.perfilStatus) || enriquecido === "ok" || enriquecido === "sem_perfil";
    if (r.estado === "refazer" && !perfilDefinitivo && /^material insuficiente/.test(String(r.motivo))) r.motivo = `aguardando o perfil do Instagram: ${r.motivo}`;
    // as tentativas gravadas são as do BANCO (retomada depois de queda), não as do laço local
    const tentativas = Math.min(3, Math.max(1, gastasDoBanco ?? r.tentativas));
    const g = await gravar(r.estado === "aprovado"
      ? { estado: "aprovado", pecas: r.pecas, motivo: corta(r.motivo, 300), tentativas }
      : { estado: "refazer", motivo: corta(r.motivo, 300), tentativas });
    // o `erro` da rota é texto fixo dela (nunca repete o conteúdo); sem ele, um 400 sem `motivos` não dizia qual trava recusou
    if (g.status !== 200) throw new Error(`sem-site salvar (${r.estado}): HTTP ${g.status}${g.corpo?.motivos ? ` (${corta([].concat(g.corpo.motivos).join("; "), 200)})` : typeof g.corpo?.erro === "string" ? `: ${corta(g.corpo.erro, 80)}` : ""}`);
    resumo = { estado: r.estado, tentativas, chamadasIa: r.chamadasIa, motivo: corta(r.motivo, 300) };
  } catch (e) {
    if (registro === "falhou") {
      log(`sem-site ${item.id}: o registro da tentativa falhou, a IA não foi chamada e nada foi gravado (o pedido volta à fila pelo banco)`);
      return { estado: "sem_registro", chamadasIa: 0, motivo: corta(e?.message, 160) };
    }
    const motivo = registro === "teto"
      ? "as 3 tentativas de IA deste pacote já foram gastas (teto de 3 tentativas no banco; o daemon caiu no meio de rodadas anteriores)"
      : `a direção das páginas sem site não rodou no daemon: ${corta(e?.message, 160)}`;
    log(`sem-site ${item.id}: ${motivo}`);
    const g = await gravar({ estado: "refazer", motivo, tentativas: registro === "teto" ? 3 : 1 }).catch(() => ({ status: 0 }));
    resumo = { estado: registro === "teto" && g.status === 200 ? "refazer" : g.status === 200 ? "erro_refazer" : "erro", chamadasIa: null, motivo };
  }
  const texto = (resumo.estado === "aprovado"
    ? `Páginas do lead sem site aprovadas nas 6 lentes (tentativa ${resumo.tentativas} de 3; ${resumo.chamadasIa} chamadas de IA). O pacote está pronto.`
    : `Páginas do lead sem site reprovadas neste ciclo (o Hub abre o próximo ciclo sozinho, com este motivo para a IA): ${resumo.motivo}`) + (aviso ? ` ${aviso}` : "");
  await hub.responder(item.id, texto);
  log(`sem-site ${item.id}: ${resumo.estado}${resumo.chamadasIa != null ? ` (${resumo.chamadasIa} IA)` : ""}`);
  return resumo;
}
