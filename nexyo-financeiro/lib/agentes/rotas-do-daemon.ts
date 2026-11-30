// As rotas do daemon do Claude (/api/hub/agente/daemon/*) sem nada do Next. O Worker atende por aqui direto
// (worker-daemon.ts), antes do OpenNext: a frio, passar pelo Next (middleware, servidor e ~470 KB de chunks carregados
// dentro da requisição) estourava o limite de CPU do Worker, e o corte no meio do carregamento deixava o módulo da rota
// pela metade no cache do isolate ("ComponentMod.handler is not a function" nas chamadas seguintes). As rotas do Next em
// app/api/hub/agente/daemon/* continuam, finas, chamando este mesmo código (next dev e testes).
// Só imports relativos e sem React/Next: este arquivo entra no bundle do Worker.
import { tokenDoDaemonValido, nomeDoDaemon } from "./daemonAuth";
import { criarFila, type BancoRpc } from "./fila-nucleo";
import { aprendizadosDoPapel, type NotaDoPapel } from "../aprendizado/contexto";
import { lerUso } from "./modelos";
import { atenderPrancheta } from "./rota-da-prancheta";
import { lerRedacaoDoDaemon } from "./rota-da-redatora";
import { atenderSemSite } from "./rota-sem-site";
import { lerRevisaoDoDaemon } from "./rota-da-revisora";

type Fila = ReturnType<typeof criarFila>;
/** Uso e voz (painel da Aurora, 20261228) são opcionais: uma fila sem eles (outra porta, teste antigo) responde 501 nessas rotas. */
export type FilaDoDaemon = Pick<Fila, "bater" | "pendentes" | "assumir" | "progresso" | "responder"> & Partial<Pick<Fila, "uso" | "transcricaoPegar" | "transcricaoConcluir" | "pranchetaLer" | "pranchetaSalvar" | "semSiteLer" | "semSiteSalvar" | "semSiteTentar" | "semSiteHistorico" | "perfilLer" | "perfilReservar" | "perfilGravar" | "revisoraPegar" | "revisoraConcluir" | "redatoraPegar" | "redatoraConcluir" | "expirarOrfaosDoDaemon">>;
/** A fila de transcrição está falhando neste isolate (para logar só quando o estado muda). */
let vozFalhando = false;
/** A expiração de órfãos está falhando neste isolate (idem). */
let orfaosFalhando = false;

/**
 * Pedido órfão expira também pelo daemon (achado do Codex, 24/11): sem isto, o pedido da Prancheta que viu 404 ficava
 * em andamento até alguém abrir a interface. Falha aqui não derruba o poll nem o batimento: só loga na mudança de estado.
 */
async function expirarOrfaos(f: FilaDoDaemon): Promise<void> {
  if (!f.expirarOrfaosDoDaemon) return;
  try {
    await f.expirarOrfaosDoDaemon();
    if (orfaosFalhando) { orfaosFalhando = false; console.info("[fila] a expiração de órfãos voltou"); }
  } catch (e) {
    if (!orfaosFalhando) { orfaosFalhando = true; console.error(`[fila] a expiração de órfãos falhou: ${(e as Error)?.message?.slice(0, 150) ?? "sem mensagem"}`); }
  }
}
const SEM_SUPORTE = () => json({ ok: false, erro: "Esta porta não atende uso, voz nem Prancheta." }, 501);

export type DepsDoDaemon = {
  /** HUB_AGENTE_TOKEN: o Bearer do daemon. */
  token: string | undefined;
  /** Criadas só depois do token conferido: sem token, nenhuma conversa com o banco. */
  fila: () => FilaDoDaemon;
  notas: (orgIds: string[]) => Promise<Map<string, NotaDoPapel[]>>;
};

export const ROTAS_DO_DAEMON = ["pendentes", "batimento", "assumir", "progresso", "responder", "uso", "transcricoes", "transcrito", "prancheta", "sem-site", "revisoes", "revisao", "redacoes", "redacao"] as const;
const PREFIXO = "/api/hub/agente/daemon/";

/** O nome da rota do daemon (sem barra final nem subcaminho), ou null se o caminho não for de uma delas. */
export function rotaDoDaemon(pathname: string): (typeof ROTAS_DO_DAEMON)[number] | null {
  if (!pathname.startsWith(PREFIXO)) return null;
  const nome = pathname.slice(PREFIXO.length).replace(/\/$/, "");
  return (ROTAS_DO_DAEMON as readonly string[]).includes(nome) ? (nome as (typeof ROTAS_DO_DAEMON)[number]) : null;
}

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });

const ehUuid = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);

async function corpo(req: Request): Promise<Record<string, unknown>> {
  const b = await req.json().catch(() => null);
  return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : {};
}

async function notasSemDerrubar(deps: DepsDoDaemon, orgIds: string[]): Promise<Map<string, NotaDoPapel[]>> {
  try {
    return await deps.notas(orgIds);
  } catch (e) {
    const { code, message } = e as { code?: string; message?: string };
    console.error(`[aprendizado] leitura das notas falhou: ${code ?? "sem_codigo"} ${message ?? "sem_mensagem"}`);
    return new Map();
  }
}

/** Atende uma rota do daemon. Método errado = 405; rota desconhecida = 404 (o Worker só manda as de ROTAS_DO_DAEMON). */
export async function atenderDaemon(req: Request, deps: DepsDoDaemon): Promise<Response> {
  const url = new URL(req.url);
  const rota = rotaDoDaemon(url.pathname);
  if (!rota) return json({ ok: false, erro: "Rota do daemon desconhecida." }, 404);
  // HEAD em pendentes vale como GET (como no Next): um monitor que bate com HEAD continua contando como batimento.
  // `revisoes` só GET: pegar muda estado (assume o pedido), e um monitor com HEAD o seguraria 12 min sem rodar.
  const aceitos = rota === "pendentes" || rota === "transcricoes" ? ["GET", "HEAD"] : rota === "revisoes" || rota === "redacoes" ? ["GET"] : ["POST"];
  if (!aceitos.includes(req.method)) return json({ ok: false, erro: "Método não permitido." }, 405);
  // permissao-ok: rota do daemon do Claude, sem sessão nem papel: a autorização é o Bearer HUB_AGENTE_TOKEN (comparação de tempo constante).
  if (!tokenDoDaemonValido(req.headers.get("authorization"), { HUB_AGENTE_TOKEN: deps.token })) {
    return json({ ok: false, erro: "Token do daemon inválido." }, 401);
  }
  const f = deps.fila();

  if (rota === "pendentes") {
    const limite = Number(url.searchParams.get("limite") ?? 5);
    await f.bater(nomeDoDaemon(url.searchParams.get("daemon"))); // cada chamada é o batimento do daemon
    await expirarOrfaos(f); // antes de ler: o órfão devolvido a `pendente` já sai nesta leitura
    // `excluir=tipo1,tipo2`: tipos de pedido que o daemon ainda não atende, filtrados na CONSULTA (antes do limite). Só [a-z0-9_].
    const excluir = (url.searchParams.get("excluir") ?? "").split(",").map((t) => t.trim()).filter((t) => /^[a-z0-9_]{1,60}$/.test(t)).slice(0, 5);
    const itens = await f.pendentes(Number.isFinite(limite) ? Math.trunc(limite) : 5, excluir);
    const notas = itens.length === 0 ? new Map<string, NotaDoPapel[]>() : await notasSemDerrubar(deps, [...new Set(itens.map((i) => i.org_id))]);
    return json({ ok: true, itens: itens.map((i) => ({ ...i, aprendizados: aprendizadosDoPapel(notas, i.org_id, i.papel) })) });
  }

  if (rota === "transcricoes") {
    // O laço da voz consulta a cada poucos segundos: também é batimento (o daemon está vivo mesmo com um claude -p longo rodando).
    await f.bater(nomeDoDaemon(url.searchParams.get("daemon")));
    if (!f.transcricaoPegar) return SEM_SUPORTE();
    try {
      const itens = await f.transcricaoPegar(1);
      if (vozFalhando) { vozFalhando = false; console.info("[voz] a fila de transcrição voltou"); }
      return json({ ok: true, itens });
    } catch (e) {
      // O daemon chama a cada 3 s (recuando até 5 min): o log é só na mudança de estado (por isolate), nunca por tentativa.
      if (!vozFalhando) { vozFalhando = true; console.error(`[voz] a fila de transcrição falhou: ${(e as Error)?.message?.slice(0, 150) ?? "sem mensagem"}`); }
      return json({ ok: false, erro: "Fila de transcrição indisponível." }, 503);
    }
  }

  if (rota === "revisoes") {
    // A revisora do piloto pela assinatura (20270107): o daemon pega um pedido por vez e roda `claude -p` sem ferramentas.
    await f.bater(nomeDoDaemon(url.searchParams.get("daemon")));
    if (!f.revisoraPegar) return SEM_SUPORTE();
    return json({ ok: true, itens: await f.revisoraPegar(nomeDoDaemon(url.searchParams.get("daemon")), 1) });
  }

  if (rota === "redacoes") {
    // A Helena do piloto pela assinatura (20270114): um pedido por vez, `claude -p` sem ferramentas, como a revisora.
    await f.bater(nomeDoDaemon(url.searchParams.get("daemon")));
    if (!f.redatoraPegar) return SEM_SUPORTE();
    return json({ ok: true, itens: await f.redatoraPegar(nomeDoDaemon(url.searchParams.get("daemon")), 1) });
  }

  const b = await corpo(req);
  await f.bater(nomeDoDaemon(b.daemon)); // toda chamada do daemon é prova de vida, inclusive ocupado
  if (rota === "batimento") {
    await expirarOrfaos(f);
    return json({ ok: true });
  }

  if (!ehUuid(b.id)) return json({ ok: false, erro: "id inválido." }, 400);
  if (rota === "assumir") {
    return (await f.assumir(b.id)) ? json({ ok: true }) : json({ ok: false, erro: "Pedido já assumido, cancelado ou expirado." }, 409);
  }
  if (rota === "progresso") {
    if (typeof b.texto !== "string" || b.texto.length > 4000) return json({ ok: false, erro: "texto inválido." }, 400);
    return (await f.progresso(b.id, b.texto)) ? json({ ok: true }) : json({ ok: false, erro: "Pedido não está em andamento." }, 409);
  }
  if (rota === "uso") {
    const u = lerUso(b);
    if (!u) return json({ ok: false, erro: "uso inválido." }, 400);
    if (!f.uso) return SEM_SUPORTE();
    return (await f.uso(b.id, u)) ? json({ ok: true }) : json({ ok: false, erro: "Pedido sem uso a gravar (já gravado, cancelado ou expirado)." }, 409);
  }
  if (rota === "transcrito") {
    const texto = typeof b.texto === "string" ? b.texto.trim() : null;
    const erro = typeof b.erro === "string" ? b.erro.slice(0, 300) : null;
    if ((texto === null) === (erro === null) || (texto !== null && texto.length > 8000)) return json({ ok: false, erro: "Mande texto ou erro." }, 400);
    if (!f.transcricaoConcluir) return SEM_SUPORTE();
    return (await f.transcricaoConcluir(b.id, texto, erro)) ? json({ ok: true }) : json({ ok: false, erro: "Transcrição não está em andamento." }, 409);
  }
  if (rota === "revisao") {
    const r = lerRevisaoDoDaemon(b);
    if (!r) return json({ ok: false, erro: "revisão inválida." }, 400);
    if (!f.revisoraConcluir) return SEM_SUPORTE();
    return (await f.revisoraConcluir(b.id, r)) ? json({ ok: true }) : json({ ok: false, erro: "Revisão não está em andamento." }, 409);
  }
  if (rota === "redacao") {
    const r = lerRedacaoDoDaemon(b);
    if (!r) return json({ ok: false, erro: "redação inválida." }, 400);
    if (!f.redatoraConcluir) return SEM_SUPORTE();
    return (await f.redatoraConcluir(b.id, r)) ? json({ ok: true }) : json({ ok: false, erro: "Redação não está em andamento." }, 409);
  }
  if (rota === "prancheta") {
    // O site do pacote na Prancheta (Task 5): `acao: "ler"` entrega o site gerado; `acao: "salvar"` grava a direção aprovada
    // (pacote -> pronto) ou a reprovação dupla (pacote -> revisar_humano). Ver rota-da-prancheta.ts.
    if (!f.pranchetaLer || !f.pranchetaSalvar) return SEM_SUPORTE();
    const r = await atenderPrancheta({ pranchetaLer: f.pranchetaLer, pranchetaSalvar: f.pranchetaSalvar }, b.id, b);
    return json(r.corpo, r.status);
  }
  if (rota === "sem-site") {
    // A direção de design das páginas do lead sem site (`ler`, `salvar`, `sondar`). Ver rota-sem-site.ts.
    if (!f.semSiteLer || !f.semSiteSalvar || !f.semSiteTentar) return SEM_SUPORTE();
    const r = await atenderSemSite({
      semSiteLer: f.semSiteLer, semSiteSalvar: f.semSiteSalvar, semSiteTentar: f.semSiteTentar,
      // o perfil do Instagram (20270123) é opcional: sem ele a rota segue só com a bio
      ...(f.perfilLer && f.perfilReservar && f.perfilGravar ? { perfilLer: f.perfilLer, perfilReservar: f.perfilReservar, perfilGravar: f.perfilGravar } : {}),
      // o histórico dos ciclos anteriores (20270124) também é opcional: sem ele o ciclo começa sem os motivos de antes
      ...(f.semSiteHistorico ? { semSiteHistorico: f.semSiteHistorico } : {}),
    }, b.id, b);
    return json(r.corpo, r.status);
  }
  if (typeof b.resposta !== "string" || !b.resposta.trim() || b.resposta.length > 20000) return json({ ok: false, erro: "resposta inválida." }, 400);
  return (await f.responder(b.id, b.resposta)) ? json({ ok: true }) : json({ ok: false, erro: "Pedido não está em andamento." }, 409);
}

export type { BancoRpc };
