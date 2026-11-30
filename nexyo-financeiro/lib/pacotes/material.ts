import type { Necessidade } from "@/lib/descobrir/fila";
import { cadastroDoLead, nomeDaPagina, PICTOGRAFICOS, textoDoCadastro, type CadastroDoLead } from "./cadastro";
import { SEGMENTO_LABEL } from "../crm/types";
import { ENDERECO, semContato } from "./contato";
import { papelDaSecao } from "./conteudo-do-site";
import { itensDoSite } from "./riqueza";
import { ehObjeto } from "./tipos";
import { CORTADA } from "./vocabulario";

/**
 * O `material` do pacote: tudo o que foi LIDO ou MEDIDO do lead, juntado pelo Worker e gravado no pacote. É a única
 * fonte do escritor IA (proposta, demo, site e texto do relatório) e a régua das travas (`escrito.ts`): todo número,
 * valor, depoimento, citação e serviço das peças tem de aparecer aqui.
 *
 * - `cadastro`: os fatos do cadastro pela régua (`cadastroDoLead`); `empresa` é o nome que as páginas mostram.
 * - `bio`: a bio cadastrada, em UNIDADES citáveis, uma por linha (`unidadesDaBio`).
 * - `siteDoLead`: o texto lido da página inicial do site PRÓPRIO do lead (só `site_tipo = 'proprio'`), com a fonte.
 * - `relatorio.achados`: os achados MEDIDOS (o relatório é medido por código; a IA só escreve a leitura deles).
 * - `servicos`: os itens da seção de serviços do site do lead (pelo título da seção), com a fonte. É a ÚNICA origem de
 *   serviço nas peças (nunca concorrente nem achado medido).
 * - `itens`: os itens de lista do site do lead (projeto, trabalho, serviço, área: `itensDoSite`), com a fonte. Saem dos
 *   trechos, por código, também na releitura (material gravado antes deles relê igual). É a origem da seção "destaques".
 * - `depoimentos`: os depoimentos do site do lead no formato `“texto” — Autor`, com a fonte. É a ÚNICA origem de
 *   depoimento; o trecho reconhecido sai de `siteDoLead.trechos` (não vira frase solta).
 * - `concorrentes`: nome e endereço dos concorrentes do mesmo nicho e cidade. Só contexto: não é régua de texto.
 * Nenhum texto com telefone ou e-mail entra (`semContato`): o material vai à IA e fica gravado no banco.
 */

export type AchadoDoMaterial = { titulo: string; evidencia: string; fonte: string; gravidade: 1 | 2 | 3 };
export type Material = {
  versao: 1;
  cadastro: CadastroDoLead;
  empresa: string;
  bio: string | null;
  siteDoLead: { fonte: string; trechos: string[] } | null;
  relatorio: { achados: AchadoDoMaterial[] };
  servicos: { texto: string; fonte: string }[];
  itens: { texto: string; fonte: string }[];
  depoimentos: { texto: string; autor: string; fonte: string }[];
  concorrentes: { nome: string; url: string }[];
};

export const TETO_DO_MATERIAL = { bio: 1000, trecho: 400, trechos: 60, achados: 12, concorrentes: 5, servicos: 12, depoimentos: 6, autor: 80 } as const;

/** `“texto” — Autor` (aspas e travessão de qualquer tipo comum): o único formato de depoimento que se reconhece. */
const DEPOIMENTO = /^\s*[“"«]([^”"»]{3,400})[”"»]\s*[—–-]\s*([\p{L}][\p{L} .'-]{1,79}?)\s*$/u;
export function depoimentoDoTrecho(t: string): { texto: string; autor: string } | null {
  const m = DEPOIMENTO.exec(t);
  return m ? { texto: m[1].trim(), autor: m[2].trim() } : null;
}

type SecaoLida = { titulo?: unknown; chamada?: unknown; paragrafos?: unknown; itens?: unknown; fonte?: unknown };
export type EntradaDoMaterial = {
  lead: { nome?: unknown; segmento?: unknown; cidade?: unknown; uf?: unknown; bio?: unknown; site_url?: unknown; site_tipo?: unknown };
  siteDoLead?: { fonte: string; secoes: SecaoLida[] } | null;
  necessidades: (Pick<Necessidade, "titulo" | "evidencia" | "fonte" | "gravidade"> & { tipo?: unknown })[];
  concorrentes: { nome: string; url: string }[];
};

const limpo = (v: unknown, teto: number): string | null => {
  const t = semContato(textoDoCadastro(v));
  return t ? t.slice(0, teto) : null;
};
const textos = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/**
 * Os textos de uma seção lida, na ordem, com o TÍTULO E O CORPO como uma unidade só para citar (item d da r4): título
 * sem pontuação final, que não é de seção conhecida (sobre, serviços) nem o nome da empresa (ou parte dele), vai junto do primeiro corpo
 * ("Frete e instalação" + "Não incluídos." = "Frete e instalação Não incluídos."). Título que termina em dois-pontos vai
 * na frente de cada item ("Não atendemos:" + "Obras comerciais"). Depoimento nunca se junta.
 */
function unidadesDaSecao(s: SecaoLida, nomes: (string | null)[]): unknown[] {
  const corpo = [s.chamada, ...textos(s.paragrafos)], itens = textos(s.itens);
  const titulo = typeof s.titulo === "string" ? s.titulo.trim() : "";
  // o nome da empresa, inteiro ou só a marca ("Clínica Exemplo" de "Clínica Exemplo Odontologia"), não se junta ao corpo
  const igual = (a: string, b: string | null) => !!b && b.trim().toLowerCase().includes(a.toLowerCase());
  if (!titulo || /[.!?…]$/u.test(titulo) || papelDaSecao(titulo) || nomes.some((n) => igual(titulo, n))) return [s.titulo, ...corpo, ...itens];
  const solto = (v: unknown) => typeof v === "string" && v.trim() !== "" && !depoimentoDoTrecho(v);
  if (titulo.endsWith(":") && itens.some(solto)) return [...corpo, ...itens.map((v) => (solto(v) ? `${titulo} ${String(v).trim()}` : v))];
  const i = corpo.findIndex(solto);
  if (i < 0) return [s.titulo, ...corpo, ...itens];
  return corpo.map((v, j) => (j === i ? `${titulo} ${String(v).trim()}` : v)).concat(itens);
}

/** Separador de unidade da bio: quebra de linha, "|", "•" e "·" (o emoji usado como marcador vira quebra antes). */
const SEPARADOR_DA_BIO = /[\n|•·]+/u;


/**
 * A bio em UNIDADES citáveis (1ª rodada do piloto, 25/11). O scraper entrega a bio numa linha só, cortada com "...", com
 * emoji como marcador e "|" como separador ("🛡️Direito do Trabalho para gestores e RH/DP ⚖️Mestre em Direito | OAB/PR ...").
 * Cada unidade é uma "frase" inteira para a trava (`partirEmFrases` corta na quebra de linha):
 *   - quebra de linha, "|", "•", "·" e o emoji (marcador) separam unidades;
 *   - unidade que termina em reticências é fragmento cortado: sai (nunca vira citação);
 *   - unidade com @handle ou endereço é contato: sai inteira; telefone ou e-mail em qualquer ponto tira a bio toda.
 * Reticências no meio da unidade não cortam (mesma regra do site, item a da r4). Idempotente: a saída, juntada por
 * quebra de linha, dá as mesmas unidades (o material gravado é relido por `lerMaterial`).
 */
export function unidadesDaBio(bio: unknown): string[] {
  // telefone ou e-mail em qualquer ponto da bio (mesmo partido entre unidades): a bio fica de fora inteira, como antes
  if (typeof bio !== "string" || !semContato(textoDoCadastro(bio)) || !semContato(textoDoCadastro(bio.replace(/[|•·]/gu, " ")))) return [];
  const out: string[] = [];
  let total = 0;
  for (const bruto of bio.normalize("NFKC").replace(PICTOGRAFICOS, "\n").split(SEPARADOR_DA_BIO)) {
    const u = textoDoCadastro(bruto);
    if (!u || CORTADA.test(u) || ENDERECO.test(u) || !semContato(u)) continue;
    if (!/[\p{L}\p{N}]/u.test(u) || out.includes(u) || total + u.length + 1 > TETO_DO_MATERIAL.bio) continue;
    out.push(u);
    total += u.length + 1;
  }
  return out;
}

export function montarMaterial(e: EntradaDoMaterial): Material {
  const cadastro = cadastroDoLead(e.lead);
  const trechos: string[] = [];
  const fonteDoSite = e.siteDoLead ? limpo(e.siteDoLead.fonte, 300) : null;
  const servicos: Material["servicos"] = [];
  const depoimentos: Material["depoimentos"] = [];
  const empresa = nomeDaPagina(e.lead.nome, cadastro.segmento);
  for (const s of e.siteDoLead?.secoes ?? []) {
    const deServicos = typeof s.titulo === "string" && papelDaSecao(s.titulo) === "servicos";
    for (const v of unidadesDaSecao(s, [empresa, cadastro.nome])) {
      const t = limpo(v, TETO_DO_MATERIAL.trecho);
      if (!t) continue;
      const dep = fonteDoSite ? depoimentoDoTrecho(t) : null;
      if (dep) {
        if (depoimentos.length < TETO_DO_MATERIAL.depoimentos) depoimentos.push({ ...dep, fonte: fonteDoSite! });
        continue;
      }
      if (!trechos.includes(t) && trechos.length < TETO_DO_MATERIAL.trechos) trechos.push(t);
    }
    if (deServicos && fonteDoSite) for (const v of textos(s.itens)) {
      const t = limpo(v, 120);
      if (t && !servicos.some((x) => x.texto === t) && servicos.length < TETO_DO_MATERIAL.servicos) servicos.push({ texto: t, fonte: fonteDoSite });
    }
  }
  const achados: AchadoDoMaterial[] = [];
  for (const n of e.necessidades) {
    const titulo = limpo(n.titulo, 200), evidencia = limpo(n.evidencia, 400), fonte = limpo(n.fonte, 300);
    if (titulo && evidencia && fonte && achados.length < TETO_DO_MATERIAL.achados) achados.push({ titulo, evidencia, fonte, gravidade: n.gravidade });
  }
  const concorrentes = e.concorrentes.flatMap((c) => {
    const nome = limpo(c.nome, 120), url = limpo(c.url, 300);
    return nome && url ? [{ nome, url }] : [];
  }).slice(0, TETO_DO_MATERIAL.concorrentes);
  return {
    versao: 1,
    cadastro,
    empresa,
    bio: unidadesDaBio(e.lead.bio).join("\n") || null,
    siteDoLead: fonteDoSite && trechos.length ? { fonte: fonteDoSite, trechos } : null,
    relatorio: { achados },
    servicos,
    itens: fonteDoSite && trechos.length ? itensDoSite(trechos, empresa).map((texto) => ({ texto, fonte: fonteDoSite })) : [],
    depoimentos,
    concorrentes,
  };
}

/** A UF por extenso: o cadastro guarda a sigla, e o texto pode dizer o nome do estado. */
export const UF_POR_EXTENSO: Record<string, string> = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo",
  GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais", PA: "Pará", PB: "Paraíba",
  PR: "Paraná", PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RS: "Rio Grande do Sul",
  RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe", TO: "Tocantins",
};

/**
 * O texto do material que vale de régua para o texto LIVRE das peças (frase com número, nome próprio): cadastro, bio,
 * trechos do site, serviços e achados medidos, mais a UF por extenso e o segmento. Depoimento e concorrente ficam de fora: depoimento só entra como
 * depoimento, e concorrente é só contexto.
 */
export function textosDoMaterial(m: Material): string[] {
  return [
    m.empresa, m.cadastro.nome, m.cadastro.segmento, m.cadastro.segmento ? SEGMENTO_LABEL[m.cadastro.segmento] : null, m.cadastro.cidade, m.cadastro.uf,
    m.cadastro.uf ? UF_POR_EXTENSO[m.cadastro.uf.toUpperCase()] : null, m.cadastro.site_url, m.bio,
    ...(m.siteDoLead?.trechos ?? []),
    ...m.servicos.map((s) => s.texto),
    ...m.relatorio.achados.flatMap((a) => [a.titulo, a.evidencia]),
  ].filter((t): t is string => typeof t === "string" && t.length > 0);
}

/** Onde a lente de fidelidade pode buscar a citação que sustenta uma alegação: o texto do material e os depoimentos. */
export function textosParaCitacao(m: Material): string[] {
  return [...textosDoMaterial(m), ...m.depoimentos.flatMap((d) => [d.texto, d.autor])];
}

/** As fontes que uma peça pode citar: a página lida, as dos achados medidos e o domínio cadastrado. */
export function fontesDoMaterial(m: Material): Set<string> {
  return new Set([
    ...(m.siteDoLead ? [m.siteDoLead.fonte] : []),
    ...m.relatorio.achados.map((a) => a.fonte),
    ...(m.cadastro.site_url ? [m.cadastro.site_url, `https://${m.cadastro.site_url}`, `https://www.${m.cadastro.site_url}`] : []),
  ]);
}

/** O material gravado, conferido de novo na leitura (vem do banco, mas é jsonb). `null` = fora do formato. */
export function lerMaterial(x: unknown): Material | null {
  if (!ehObjeto(x) || x.versao !== 1 || !ehObjeto(x.cadastro) || !ehObjeto(x.relatorio) || typeof x.empresa !== "string") return null;
  const achados = textos(x.relatorio.achados);
  const conc = textos(x.concorrentes);
  const site = ehObjeto(x.siteDoLead) ? x.siteDoLead : null;
  const m = montarMaterialDeVolta({
    cadastro: x.cadastro, empresa: x.empresa, bio: x.bio,
    siteDoLead: site ? { fonte: site.fonte, trechos: textos(site.trechos) } : null,
    achados, concorrentes: conc,
  });
  // serviços e depoimentos gravados: conferidos de novo (texto limpo, fonte = a página lida); pacote antigo = nenhum
  const fonte = m.siteDoLead?.fonte ?? null;
  m.servicos = fonte ? textos(x.servicos).filter(ehObjeto).flatMap((s) => {
    const t = limpo(s.texto, 120);
    return t && s.fonte === fonte ? [{ texto: t, fonte }] : [];
  }).slice(0, TETO_DO_MATERIAL.servicos) : [];
  m.depoimentos = fonte ? textos(x.depoimentos).filter(ehObjeto).flatMap((d) => {
    const t = limpo(d.texto, TETO_DO_MATERIAL.trecho), a = limpo(d.autor, TETO_DO_MATERIAL.autor);
    return t && a && d.fonte === fonte ? [{ texto: t, autor: a, fonte }] : [];
  }).slice(0, TETO_DO_MATERIAL.depoimentos) : [];
  return m;
}

function montarMaterialDeVolta(x: { cadastro: Record<string, unknown>; empresa: string; bio: unknown; siteDoLead: { fonte: unknown; trechos: unknown[] } | null; achados: unknown[]; concorrentes: unknown[] }): Material {
  const m = montarMaterial({
    lead: { ...x.cadastro, bio: x.bio },
    siteDoLead: x.siteDoLead && typeof x.siteDoLead.fonte === "string" ? { fonte: x.siteDoLead.fonte, secoes: [{ paragrafos: x.siteDoLead.trechos }] } : null,
    necessidades: x.achados.filter(ehObjeto).map((a) => ({ titulo: String(a.titulo ?? ""), evidencia: String(a.evidencia ?? ""), fonte: String(a.fonte ?? ""), gravidade: [1, 2, 3].includes(a.gravidade as number) ? (a.gravidade as 1 | 2 | 3) : 1 })),
    concorrentes: x.concorrentes.filter(ehObjeto).map((c) => ({ nome: String(c.nome ?? ""), url: String(c.url ?? "") })),
  });
  // o nome da página gravado pode ser o rótulo do nicho (nome recusado): vale o recalculado do cadastro
  return m;
}
