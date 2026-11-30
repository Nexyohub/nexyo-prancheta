// A rota `sem-site` do daemon (/api/hub/agente/daemon/sem-site): o daemon do Mac lê as peças do lead sem site e grava o
// resultado da direção de design (aprovada ou `refazer`). Fica no bundle do Worker, então: só imports relativos, sem
// React/Next, sem o acervo de referências e sem nada que chame IA (`sem-site-fora-do-worker.test.ts`).
//
// O Hub NÃO confia no que volta do daemon: `aprovado` só grava o que o próprio Hub gerou (as peças da coluna `demo`) mais a
// direção, depois de `validarRetornoSemSite` conferir esquema, listas fechadas, travas do texto e FIDELIDADE à bio (a
// `leitura` do lead é obrigatória aqui: sem ela a rota nem confere). `refazer` não grava visual nenhum.
import { exigirSemContato } from "../pacotes/contato";
import { MAX_TENTATIVAS, bioLimpa, fraseDoPerfilCitavel, validarRetornoSemSite } from "../pacotes/validar-direcao-sem-site.rota";
import { validarFrasesDoPerfil, type FraseDoPerfil } from "../pacotes/perfil-instagram";

/** O que `hub_pacote_sem_site_ler` devolve: sem telefone nem e-mail do lead. */
export type LinhaSemSite = { pacote_id: string; lead_nome: string; segmento: string | null; bio: string | null; faixa: string | null; demo: Record<string, unknown>; tentativa: number };

export type FilaSemSite = {
  semSiteLer(id: string): Promise<LinhaSemSite | null>;
  semSiteSalvar(id: string, estado: "aprovado" | "refazer", pecas: Record<string, unknown> | null, motivo: string | null, tentativas: number): Promise<string>;
  /** Conta uma tentativa de IA no banco ANTES de ela rodar: `ok` (com o total gasto), `teto` (já são 3), `pedido_invalido` ou `nao_aguarda`. */
  semSiteTentar(id: string): Promise<{ resultado: string; gastas: number }>;
  /**
   * O perfil do Instagram do lead (20270123). Opcionais: Worker sem a migração segue sem perfil (`sem_suporte`).
   * `perfilLer`: a linha do lead (status e frases), ou `null` se nunca foi buscado.
   * `perfilReservar`: `buscar` (com o @), `ja_tem`, `saldo_baixo`, `teto_dia`, `sem_handle` ou `nao_aguarda`.
   * `perfilGravar`: `ok`, `nao_reservado`, `nao_aguarda` ou `pedido_invalido`.
   */
  perfilLer?(id: string): Promise<{ status: string; frases: FraseDoPerfil[] } | null>;
  /** Os motivos dos ciclos anteriores do pacote (20270124, os 5 últimos). Opcional: Worker sem a migração segue sem histórico. */
  semSiteHistorico?(id: string): Promise<string[]>;
  perfilReservar?(id: string, saldo: number): Promise<{ decisao: string; handle: string | null }>;
  perfilGravar?(id: string, status: "ok" | "sem_perfil" | "erro", frases: FraseDoPerfil[], creditos: number, saldo: number | null): Promise<string>;
};

/** As frases gravadas, conferidas de novo (o JSON veio do banco): só as que ainda passam no filtro. */
const frasesGravadas = (x: unknown): FraseDoPerfil[] =>
  (Array.isArray(x) ? x : []).filter((f): f is FraseDoPerfil => ehObjeto(f) && typeof f.texto === "string" && fraseDoPerfilCitavel(f.texto)
    && (f.fonte === "bio_inteira" || (f.fonte === "legenda" && typeof f.post === "string")));
async function perfilDoPedido(f: FilaSemSite, id: string): Promise<{ perfil: FraseDoPerfil[] | null; perfilStatus: string | null }> {
  if (!f.perfilLer) return { perfil: null, perfilStatus: "sem_suporte" };
  // Banco sem a migração 20270123 (Worker subiu antes) ou RPC que falhou: segue SEM o perfil, como Worker antigo. Nunca 500:
  // a leitura e a gravação da direção não podem depender do enriquecimento (revisão da Sonnet do c5b5d43e, A1).
  let p: Awaited<ReturnType<NonNullable<FilaSemSite["perfilLer"]>>>;
  try { p = await f.perfilLer(id); } catch (e) {
    console.error("[sem-site] perfil: leitura falhou; sigo sem o perfil", e instanceof Error ? e.message.split("\n")[0] : e);
    return { perfil: null, perfilStatus: "sem_suporte" };
  }
  if (!p) return { perfil: null, perfilStatus: null };
  const frases = p.status === "ok" ? frasesGravadas(p.frases) : [];
  return { perfil: frases.length ? frases : null, perfilStatus: p.status };
}
/** O histórico dos ciclos que reprovaram (laço automático, 20270124). Sem o método ou com a RPC falhando: vazio, nunca 500. */
async function historicoDoPedido(f: FilaSemSite, id: string): Promise<string[]> {
  if (!f.semSiteHistorico) return [];
  let h: unknown;
  try { h = await f.semSiteHistorico(id); } catch (e) {
    console.error("[sem-site] histórico: leitura falhou; sigo sem ele", e instanceof Error ? e.message.split("\n")[0] : e);
    return [];
  }
  return (Array.isArray(h) ? h : []).filter((m): m is string => typeof m === "string" && m.trim() !== "").slice(-5).map((m) => m.slice(0, 300));
}
const inteiroNaoNegativo = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x >= 0;

type Corpo = Record<string, unknown>;
type Resposta = { status: number; corpo: Record<string, unknown> };

const ehObjeto = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const NAO_AGUARDA = { status: 409, corpo: { ok: false, codigo: "nao_aguarda", erro: "Pedido não está em andamento ou o pacote não aguarda a direção das páginas sem site." } } as const;

/** O rótulo da faixa de seguidores, lido das peças que o Hub gerou (não do que o daemon manda). */
const faixaDas = (demo: Record<string, unknown>): string | null => {
  const p = demo.presenca;
  const f = ehObjeto(p) ? p.faixa : null;
  return ehObjeto(f) && typeof f.rotulo === "string" ? f.rotulo : null;
};

/** Deadlock (40P01) ou falha de serialização do banco: o daemon repete a gravação, que é idempotente. */
const TENTAR_DE_NOVO: Resposta = { status: 503, corpo: { ok: false, codigo: "tentar_de_novo", erro: "O banco pediu para tentar de novo (deadlock)." } };
const ehDeadlock = (e: unknown) => /deadlock|40P01|40001|could not serialize/i.test(String((e as { message?: string })?.message ?? e));

export async function atenderSemSite(f: FilaSemSite, id: string, b: Corpo): Promise<Resposta> {
  try {
    return await atender(f, id, b);
  } catch (e) {
    if (b.acao === "salvar" && ehDeadlock(e)) return TENTAR_DE_NOVO;
    throw e;
  }
}

async function atender(f: FilaSemSite, id: string, b: Corpo): Promise<Resposta> {
  // O daemon sonda a rota antes de assumir o pedido: 404 = rota não registrada (não queima tentativa); qualquer outra resposta, existe.
  if (b.acao === "sondar") return { status: 200, corpo: { ok: true } };
  if (b.acao === "ler") {
    const l = await f.semSiteLer(id);
    // `codigo` explícito: é o único 409 com que o daemon encerra o pedido sem gravar
    if (!l) return { ...NAO_AGUARDA };
    const { perfil, perfilStatus } = await perfilDoPedido(f, id);
    const historico = await historicoDoPedido(f, id);
    return {
      status: 200,
      corpo: { ok: true, entrada: { pecas: l.demo, nome: l.lead_nome, segmento: l.segmento ?? "", bio: bioLimpa(l.bio), faixa: faixaDas(l.demo), tentativa: l.tentativa, perfil, perfilStatus, historico } },
    };
  }
  if (b.acao === "perfil_reservar") {
    // o saldo vem da consulta grátis do daemon (credit-balance), ANTES da chamada paga; o banco recusa abaixo de 500
    if (!inteiroNaoNegativo(b.saldo)) return { status: 400, corpo: { ok: false, erro: "saldo deve ser um inteiro (a consulta grátis de saldo, antes da chamada)." } };
    if (!f.perfilReservar) return { status: 409, corpo: { ok: false, codigo: "sem_suporte", erro: "O Hub ainda não guarda o perfil do Instagram." } };
    const r = await f.perfilReservar(id, b.saldo);
    return { status: 200, corpo: { ok: true, decisao: r.decisao, handle: r.handle } };
  }
  if (b.acao === "perfil_gravar") {
    if (!f.perfilGravar) return { status: 409, corpo: { ok: false, codigo: "sem_suporte", erro: "O Hub ainda não guarda o perfil do Instagram." } };
    const st = b.status;
    if (st !== "ok" && st !== "sem_perfil" && st !== "erro") return { status: 400, corpo: { ok: false, erro: "status deve ser ok, sem_perfil ou erro." } };
    if (!inteiroNaoNegativo(b.creditos) || b.creditos > 2) return { status: 400, corpo: { ok: false, erro: "creditos deve ser um inteiro de 0 a 2." } };
    if (b.saldo !== null && b.saldo !== undefined && !inteiroNaoNegativo(b.saldo)) return { status: 400, corpo: { ok: false, erro: "saldo deve ser um inteiro ou null." } };
    let frases: FraseDoPerfil[] = [];
    if (st === "ok") {
      const v = validarFrasesDoPerfil(b.frases);
      if (!v.ok) return { status: 400, corpo: { ok: false, erro: "Frases do perfil reprovadas na rota.", motivos: [v.motivo] } };
      try { exigirSemContato(v.frases, "frases"); } catch { return { status: 400, corpo: { ok: false, erro: "frases com telefone ou e-mail." } }; }
      frases = v.frases;
    }
    const r = await f.perfilGravar(id, st, frases, b.creditos, (b.saldo as number | null | undefined) ?? null);
    if (r === "ok") return { status: 200, corpo: { ok: true } };
    return { status: 409, corpo: { ok: false, codigo: r, erro: "O perfil deste lead não está reservado para gravar." } };
  }
  if (b.acao === "tentar") {
    const t = await f.semSiteTentar(id);
    if (t.resultado === "ok") return { status: 200, corpo: { ok: true, gastas: t.gastas } };
    if (t.resultado === "teto") return { status: 409, corpo: { ok: false, codigo: "teto", gastas: t.gastas, erro: `As ${MAX_TENTATIVAS} tentativas de IA deste pacote já foram gastas.` } };
    return { ...NAO_AGUARDA };
  }
  if (b.acao !== "salvar") return { status: 400, corpo: { ok: false, erro: "acao deve ser ler, tentar, salvar, perfil_reservar ou perfil_gravar." } };
  if (b.estado !== "aprovado" && b.estado !== "refazer") return { status: 400, corpo: { ok: false, erro: "estado deve ser aprovado ou refazer." } };
  const estado = b.estado;
  const tentativas = b.tentativas;
  if (typeof tentativas !== "number" || !Number.isInteger(tentativas) || tentativas < 1 || tentativas > MAX_TENTATIVAS) {
    return { status: 400, corpo: { ok: false, erro: `tentativas deve ser de 1 a ${MAX_TENTATIVAS}.` } };
  }
  const motivo = typeof b.motivo === "string" ? b.motivo.trim().slice(0, 300) : "";
  if (estado === "refazer" && !motivo) return { status: 400, corpo: { ok: false, erro: "motivo obrigatório quando refazer." } };
  if (motivo) {
    try {
      exigirSemContato(motivo, "motivo");
    } catch {
      return { status: 400, corpo: { ok: false, erro: "motivo com telefone ou e-mail." } };
    }
  }
  if (estado === "refazer") {
    // o que o daemon mandou em `pecas` é descartado: refazer nunca grava visual
    const r = await f.semSiteSalvar(id, "refazer", null, motivo, tentativas);
    return resultado(r);
  }
  if (!ehObjeto(b.pecas)) return { status: 400, corpo: { ok: false, erro: "pecas obrigatórias quando aprovado." } };
  const atual = await f.semSiteLer(id);
  if (!atual) return { ...NAO_AGUARDA };
  const { perfil } = await perfilDoPedido(f, id);
  const v = validarRetornoSemSite(atual.demo, b.pecas, {
    segmento: atual.segmento, leitura: { nome: atual.lead_nome, bio: bioLimpa(atual.bio), perfil },
  });
  if (!v.ok) return { status: 400, corpo: { ok: false, erro: "Direção reprovada na rota.", motivos: v.motivos.slice(0, 6) } };
  try {
    exigirSemContato(v.pecas, "pecas");
  } catch {
    return { status: 400, corpo: { ok: false, erro: "peças com telefone ou e-mail." } };
  }
  return resultado(await f.semSiteSalvar(id, "aprovado", v.pecas, motivo || null, tentativas));
}

function resultado(r: string): Resposta {
  if (r === "ok") return { status: 200, corpo: { ok: true } };
  if (r === "nao_aguarda") return { status: 409, corpo: { ok: false, erro: "O pacote já saiu de aguardando_prancheta." } };
  return { status: 409, corpo: { ok: false, erro: "Pedido inválido para a direção das páginas sem site." } };
}
