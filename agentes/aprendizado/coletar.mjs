import { mascarar } from "./mascarar.mjs";

const PAGINA = 1000;
const MAX_PAGINAS = 200;
const AUSENTE = new Set(["42P01", "PGRST205"]);
const AVANCO = new Set(["respondeu", "reuniao", "diagnostico", "proposta", "negociacao", "cobrando", "fechado"]);

export function criarLeitor({ url, chave, fetchFn = fetch }) {
  const headers = { apikey: chave, authorization: `Bearer ${chave}`, "range-unit": "items" };
  async function ler(tabela, consulta) {
    const todas = [];
    for (let p = 0; p < MAX_PAGINAS; p++) {
      const r = await fetchFn(`${url}/rest/v1/${tabela}?${consulta}`, {
        method: "GET",
        headers: { ...headers, range: `${p * PAGINA}-${p * PAGINA + PAGINA - 1}` },
      });
      if (r.status === 416) return todas;
      if (r.status === 404) {
        const corpo = await r.json().catch(() => ({}));
        if (AUSENTE.has(corpo?.code)) return [];
      }
      if (r.status !== 200 && r.status !== 206) throw new Error(`leitura ${tabela}: HTTP ${r.status}`);
      const parte = await r.json();
      todas.push(...parte);
      if (parte.length < PAGINA) return todas;
    }
    throw new Error(`leitura ${tabela}: limite de páginas`);
  }
  return { ler };
}

const taxa = (contatados, responderam) => (contatados ? Math.round((responderam / contatados) * 100) / 100 : 0);

function contar(itens, chaveDe) {
  const m = new Map();
  for (const x of itens) {
    const k = chaveDe(x);
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

function taxas(grupos) {
  return [...grupos.entries()]
    .map(([chave, g]) => ({ chave, contatados: g.contatados, responderam: g.responderam, taxa: taxa(g.contatados, g.responderam) }))
    .sort((a, b) => b.contatados - a.contatados || a.chave.localeCompare(b.chave));
}

function somar(mapa, chave, respondeu) {
  const g = mapa.get(chave) ?? { contatados: 0, responderam: 0 };
  g.contatados += 1;
  if (respondeu) g.responderam += 1;
  mapa.set(chave, g);
}

export async function coletar({ leitor, org, inicio, fim, acumulado = null }) {
  const i = inicio.toISOString();
  const f = fim.toISOString();
  const a = acumulado && acumulado < inicio ? acumulado.toISOString() : i;
  const o = `org_id=eq.${org}`;
  const na = (campo, de = i) => `${campo}=gte.${de}&${campo}=lt.${f}`;
  const cmp = (v) => (v ? new Date(v).toISOString() : null);
  const desde = (de) => (v) => {
    const t = cmp(v);
    return typeof t === "string" && t >= de && t < f;
  };
  const dentro = desde(i);

  const [leads, stages, eventosBr, respostasBr, entradasBr, conversas, propostasBr, tarefasBr, notasBr, configBr] = await Promise.all([
    leitor.ler("crm_leads", `${o}&order=id&select=id,segmento,origem,stage_key,contatado_em,created_at`),
    leitor.ler("crm_stages", `${o}&order=key,id&select=key,final`),
    leitor.ler("crm_events", `${o}&tipo=in.(whatsapp,email)&${na("created_at", a)}&order=id&select=lead_id,tipo,texto,created_at`),
    leitor.ler("crm_respostas", `${o}&${na("criado_em", a)}&order=id&select=lead_id,mensagem,classe,criado_em`),
    leitor.ler("mensagens", `${o}&direcao=eq.entrada&${na("criado_em", a)}&order=id&select=conversa_id,texto,criado_em`),
    leitor.ler("conversas", `${o}&order=id&select=id,contato_id`),
    leitor.ler("crm_propostas", `${o}&${na("criado_em")}&order=id&select=status,criado_em`),
    leitor.ler("hub_auto_tarefas", `${o}&estado=eq.humano&${na("criado_em")}&order=criado_em,id&select=motivo,estado,criado_em`),
    leitor.ler("hub_aprendizado_notas", `${o}&ativa=eq.true&order=id&select=chave,texto`),
    leitor.ler("hub_config_versoes", `${o}&ativa=eq.true&chave=not.in.(metodo:helena,correcoes:helena)&order=id&select=chave,conteudo`),
  ]);

  const finais = new Set(stages.filter((s) => s.final).map((s) => s.key));
  const porId = new Map(leads.map((l) => [l.id, l]));
  const conversaLead = new Map();
  for (const c of conversas) if (c.contato_id) conversaLead.set(c.id, c.contato_id);

  function agregar(naJanela) {
    const eventos = eventosBr.filter((e) => naJanela(e.created_at));
    const respostas = respostasBr.filter((r) => naJanela(r.criado_em));
    const entradas = entradasBr.filter((m) => naJanela(m.criado_em));
    const eventosDoLead = new Map();
    for (const e of eventos) {
      if (!eventosDoLead.has(e.lead_id)) eventosDoLead.set(e.lead_id, []);
      eventosDoLead.get(e.lead_id).push(e);
    }
    const contatados = new Set();
    for (const l of leads) if (naJanela(l.contatado_em)) contatados.add(l.id);
    for (const id of eventosDoLead.keys()) if (porId.has(id)) contatados.add(id);
    const comResposta = new Set(respostas.map((r) => r.lead_id));
    for (const m of entradas) if (conversaLead.has(m.conversa_id)) comResposta.add(conversaLead.get(m.conversa_id));
    const respondeu = (l) => AVANCO.has(l.stage_key) || comResposta.has(l.id);
    const porSegmento = new Map();
    const porCanal = new Map();
    let responderam = 0;
    for (const id of contatados) {
      const l = porId.get(id);
      const r = respondeu(l);
      if (r) responderam += 1;
      somar(porSegmento, l.segmento || "sem_segmento", r);
      const evs = (eventosDoLead.get(id) ?? []).slice().sort((x, y) => x.created_at.localeCompare(y.created_at));
      somar(porCanal, evs[0]?.tipo ?? "desconhecido", r);
    }
    return { eventos, respostas, entradas, contatados, respondeu, contatos: { total: contatados.size, responderam }, porSegmento: taxas(porSegmento), porCanal: taxas(porCanal) };
  }

  const recente = agregar(dentro);
  const { eventos, respostas, entradas, contatados, respondeu } = recente;
  const propostas = propostasBr.filter((p) => dentro(p.criado_em));
  const tarefas = tarefasBr.filter((t) => dentro(t.criado_em) && (t.estado ?? "humano") === "humano");

  const abordagens = [];
  const usados = new Map();
  const saidas = eventos.slice().sort((a, b) => b.created_at.localeCompare(a.created_at));
  for (const e of saidas) {
    const l = porId.get(e.lead_id);
    if (!l || !e.texto) continue;
    const segmento = l.segmento || "sem_segmento";
    const r = respondeu(l);
    const k = `${segmento}|${r}`;
    if ((usados.get(k) ?? 0) >= 6) continue;
    usados.set(k, (usados.get(k) ?? 0) + 1);
    abordagens.push({ segmento, respondeu: r, texto: mascarar(e.texto) });
  }

  const objecoes = [
    ...respostas.filter((r) => r.mensagem).map((r) => ({ classe: r.classe || "sem_classe", texto: mascarar(r.mensagem) })),
    ...entradas.filter((m) => m.texto).map((m) => ({ classe: "mensagem", texto: mascarar(m.texto) })),
  ].slice(0, 40);

  const passagens = [...contar(tarefas, (t) => mascarar(t.motivo || "sem_motivo")).entries()].map(([motivo, n]) => ({ motivo, n })).sort((a, b) => b.n - a.n);
  const propostasPorStatus = [...contar(propostas, (p) => p.status || "sem_status").entries()].map(([status, n]) => ({ status, n })).sort((a, b) => b.n - a.n);

  const origens = new Map();
  for (const l of leads) {
    if (!dentro(l.created_at)) continue;
    const g = origens.get(l.origem || "desconhecida") ?? { leads: 0, contatados: 0, responderam: 0, ganhos: 0 };
    g.leads += 1;
    if (contatados.has(l.id)) g.contatados += 1;
    if (respondeu(l)) g.responderam += 1;
    if (finais.has(l.stage_key) && l.stage_key !== "perdido") g.ganhos += 1;
    origens.set(l.origem || "desconhecida", g);
  }
  const descobertas = [...origens.entries()].map(([origem, g]) => ({ origem, ...g })).sort((a, b) => b.leads - a.leads);

  const longo = a < i ? agregar(desde(a)) : null;
  return {
    janela: { inicio: i, fim: f },
    vazio: contatados.size === 0 && objecoes.length === 0 && propostasPorStatus.length === 0,
    contatos: recente.contatos,
    porSegmento: recente.porSegmento,
    porCanal: recente.porCanal,
    abordagens,
    objecoes,
    passagens,
    propostas: propostasPorStatus,
    descobertas,
    notasAtivas: notasBr.map((n) => ({ chave: n.chave, texto: mascarar(n.texto) })),
    configAtiva: configBr.map((c) => ({ chave: c.chave, conteudo: c.conteudo })),
    ...(longo ? { acumulado: { janela: { inicio: a, fim: f }, contatos: longo.contatos, porSegmento: longo.porSegmento, porCanal: longo.porCanal } } : {}),
  };
}
