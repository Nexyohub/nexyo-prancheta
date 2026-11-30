// A rota `prancheta` do daemon (/api/hub/agente/daemon/prancheta): o daemon do Mac lê o MATERIAL do lead e grava as
// quatro peças que a IA escreveu (proposta, demo, site e texto do relatório) e a direção visual. Fica no bundle do
// Worker, então: só imports relativos, sem React/Next, sem o acervo de referências e sem nada que chame IA
// (`prancheta-fora-do-worker.test.ts`).
//
// O Hub NÃO confia no que volta do daemon (Etapa 2, 24/11): o escrito passa de novo pelas travas (`validarEscrito`,
// validação positiva contra o material GRAVADO no pacote: todo número, valor, depoimento, citação e serviço tem de
// estar nele; preço nunca; contato nunca), o visual passa de novo em `validarVisualDoSite`, e site e demo são montados
// aqui (`pecasDoEscrito`). Só então vai ao banco.
import { exigirSemContato, temContato } from "../pacotes/contato";
import { citaPreco } from "../fluxo/negocio";
import { pareceEndereco } from "../pacotes/riqueza";
import { validarVisualDoSite } from "../pacotes/direcao";
import { cadastroDoLead, type CadastroDoLead } from "../pacotes/cadastro";
import { lerMaterial, montarMaterial, type Material } from "../pacotes/material";
import { falaDeDinheiro, pecasDoEscrito, validarEscrito } from "../pacotes/escrito";
import type { LinhaDaPrancheta } from "./fila-nucleo";

export type FilaDaPrancheta = {
  pranchetaLer(id: string): Promise<LinhaDaPrancheta | null>;
  pranchetaSalvar(
    id: string, aprovado: boolean, site: Record<string, unknown> | null, motivo: string | null,
    demo?: Record<string, unknown> | null, proposta?: Record<string, unknown> | null, relatorio?: Record<string, unknown> | null,
    notas?: string[] | null,
  ): Promise<string>;
};

type Corpo = Record<string, unknown>;
type Resposta = { status: number; corpo: Record<string, unknown> };

const ehObjeto = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

/** JSON com chaves ordenadas: o jsonb do Postgres reordena chaves, então a comparação é pelo conteúdo. */
function canonico(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(canonico).join(",")}]`;
  if (ehObjeto(x)) return `{${Object.keys(x).filter((k) => x[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonico(x[k])}`).join(",")}}`;
  return JSON.stringify(x ?? null);
}

/**
 * O `visual` aceito é o que `validarVisualDoSite` devolve IGUAL ao que chegou (revisão Opus do fc9c4448): esquema fechado,
 * paleta HEX com contraste AA, as duas fontes da lista `FONTES_GOOGLE`, layout da lista e SEM o `tom` (frase livre da IA,
 * que fica só no que vai à revisora). Antes, qualquer texto `[A-Za-z0-9 ]` passava como fonte ("Filmes por um real").
 */
function visualValido(v: unknown): boolean {
  if (v === undefined) return true;
  const conferido = validarVisualDoSite(v);
  return conferido !== null && canonico(conferido) === canonico(v);
}

/** O mesmo texto de `MOTIVO_MATERIAL_INSUFICIENTE` (riqueza.ts), repetido aqui para o bundle do Worker não puxar a régua. */
export const MOTIVO_SEM_MATERIAL = "material insuficiente para página completa";

const PRECO = /R\$|\breais\b|\bpre[çc]o/iu;
/** Os trechos entre aspas da nota (o que veio da peça ou do material); o resto é o caminho e a regra, nunca endereço. */
const citados = (t: string) => [...t.matchAll(/[“"«]([^”"»]+)[”"»]/gu)].map((m) => m[1]);
/**
 * As notas do ciclo reprovado (20270125): os motivos por extenso que o daemon mandou, para o PRÓXIMO ciclo refazer
 * sabendo o que já foi reprovado. Só texto, até 12, cada um com até 300 caracteres; o que tiver contato ou preço sai.
 */
export function notasDoCiclo(x: unknown): string[] {
  if (!Array.isArray(x)) return [];
  const vistas = new Set<string>();
  for (const m of x) {
    if (typeof m !== "string") continue;
    const t = m.replace(/\s+/g, " ").trim().slice(0, 300);
    if (!t || temContato(t) || PRECO.test(t) || citaPreco(t) || citados(t).some((c) => pareceEndereco(c) || falaDeDinheiro(c))) continue;
    vistas.add(t);
    if (vistas.size >= 12) break;
  }
  return [...vistas];
}

/** O histórico gravado, achatado para o daemon: "ciclo N: <nota>" (ou o motivo, se o ciclo não tem notas). */
function historicoDe(h: unknown): string[] {
  if (!Array.isArray(h)) return [];
  const linhas = h.filter(ehObjeto).flatMap((c) => {
    const ciclo = typeof c.ciclo === "number" ? c.ciclo : "?";
    const notas = notasDoCiclo(c.notas);
    const motivo = typeof c.motivo === "string" ? notasDoCiclo([c.motivo]) : [];
    return (notas.length ? notas : motivo).map((n) => `ciclo ${ciclo}: ${n}`);
  });
  return linhas.slice(-40);
}

const LENTES = ["travas", "fidelidade", "layout", "estrategia", "seguranca", "desempenho"] as const;
/**
 * O motivo que a rota GRAVA (em `etapas.site` e em `erros`) é um código fechado, nunca o texto da IA: "aprovado nas 4
 * lentes" ou "reprovado nas 3 tentativas: <nomes>", com os nomes tirados da lista fechada (as travas, as lentes do site
 * e "demo <lente>"). O texto livre do daemon (os motivos por extenso) fica no log dele.
 */
export function motivoFechado(aprovado: boolean, motivo: unknown): string {
  if (aprovado) return "aprovado nas 4 lentes";
  const texto = typeof motivo === "string" ? motivo : "";
  // o porteiro de riqueza: o banco o reconhece pelo começo e pula o lead (20270125), sem refazer
  if (texto.startsWith(MOTIVO_SEM_MATERIAL)) return MOTIVO_SEM_MATERIAL;
  if (/^(?:a Prancheta não rodou|erro técnico)/.test(texto)) return "erro técnico no daemon da Prancheta";
  const falhas = [
    ...LENTES.filter((l) => new RegExp(`(?:^|; )${l}:`).test(texto)),
    ...LENTES.filter((l) => new RegExp(`(?:^|; )demo ${l}:`).test(texto)).map((l) => `demo ${l}`),
  ];
  return falhas.length ? `reprovado nas 3 tentativas: ${falhas.join(", ")}` : "reprovado na revisão da Prancheta";
}

/** Só a estética do site atual do lead (o resto de `sinais` não sai do Hub). */
const esteticaDe = (sinais: unknown): string[] =>
  ehObjeto(sinais) && Array.isArray(sinais.estetica) ? sinais.estetica.filter((x): x is string => typeof x === "string").slice(0, 8) : [];

/** A fonte única dos fatos do cadastro (`cadastroDoLead`), sobre a linha VIVA do lead que o Hub lê. */
const cadastroDa = (l: LinhaDaPrancheta): CadastroDoLead => cadastroDoLead({ nome: l.lead_nome, segmento: l.segmento, cidade: l.cidade, uf: l.uf, site_url: l.site_url, site_tipo: l.site_tipo });

/**
 * O material do pacote. Pacote fechado antes da Etapa 2 não o tem: sai um só do cadastro e da bio (sem site lido, sem
 * achado, sem concorrente), nunca inventado.
 */
const materialDa = (l: LinhaDaPrancheta): Material =>
  lerMaterial(l.material) ?? montarMaterial({ lead: { nome: l.lead_nome, segmento: l.segmento, cidade: l.cidade, uf: l.uf, bio: l.bio, site_url: l.site_url, site_tipo: l.site_tipo }, necessidades: [], concorrentes: [] });

const NAO_AGUARDA = "Pedido não está em andamento ou o pacote não aguarda a Prancheta.";

export async function atenderPrancheta(f: FilaDaPrancheta, id: string, b: Corpo): Promise<Resposta> {
  if (b.acao === "ler") {
    const l = await f.pranchetaLer(id);
    // `codigo` explícito: é o único 409 com que o daemon encerra o pedido sem gravar (achado 3 do Codex, 24/11)
    if (!l) return { status: 409, corpo: { ok: false, codigo: "nao_aguarda", erro: NAO_AGUARDA } };
    const c = cadastroDa(l);
    return {
      status: 200,
      corpo: { ok: true, entrada: { empresa: c.nome ?? "", segmento: c.segmento, cidade: c.cidade, uf: c.uf, site_url: c.site_url, site_tipo: c.site_tipo, sinais: { estetica: esteticaDe(l.sinais) }, material: materialDa(l), historico: historicoDe(l.historico) } },
    };
  }
  if (b.acao !== "salvar") return { status: 400, corpo: { ok: false, erro: "acao deve ser ler ou salvar." } };
  if (typeof b.aprovado !== "boolean") return { status: 400, corpo: { ok: false, erro: "aprovado inválido." } };
  // o texto da IA não é gravado como motivo: vira o código fechado (`motivoFechado`)
  const motivo = motivoFechado(b.aprovado, b.motivo);
  if (!b.aprovado) {
    // não vai a humano (20270125): o banco refaz no próximo ciclo com estas notas, ou pula o lead sem material
    const r = await f.pranchetaSalvar(id, false, null, motivo, null, null, null, notasDoCiclo(b.motivos));
    return resposta(r);
  }
  if (!ehObjeto(b.escrito)) return { status: 400, corpo: { ok: false, erro: "escrito obrigatório quando aprovado." } };
  if (b.visual !== undefined && b.visual !== null && !visualValido(b.visual)) return { status: 400, corpo: { ok: false, erro: "visual fora do formato." } };
  const atual = await f.pranchetaLer(id);
  if (!atual) return { status: 409, corpo: { ok: false, erro: NAO_AGUARDA } };
  const material = materialDa(atual);
  const conferido = validarEscrito(b.escrito, material);
  if (!conferido.ok) return { status: 400, corpo: { ok: false, erro: "O escrito não passou nas travas.", motivos: conferido.motivos.slice(0, 10) } };
  const visual = b.visual ? validarVisualDoSite(b.visual) : null;
  // as frases citadas viram o texto corrido que o banco grava (a citação fica só no escrito conferido)
  const pecas = pecasDoEscrito(conferido.pecas, material, visual);
  const { site, demo } = pecas;
  const proposta = pecas.proposta as unknown as Record<string, unknown>;
  const relatorio = pecas.relatorio as unknown as Record<string, unknown>;
  try {
    exigirSemContato({ site, demo, proposta, relatorio }, "pacote");
  } catch {
    return { status: 400, corpo: { ok: false, erro: "peça com telefone ou e-mail." } };
  }
  const r = await f.pranchetaSalvar(id, true, site as unknown as Record<string, unknown>, motivo, demo as unknown as Record<string, unknown>, proposta, relatorio);
  return resposta(r);
}

function resposta(r: string): Resposta {
  if (r === "ok") return { status: 200, corpo: { ok: true } };
  if (r === "nao_aguarda") return { status: 409, corpo: { ok: false, erro: "O pacote já saiu de aguardando_prancheta." } };
  return { status: 409, corpo: { ok: false, erro: "Pedido inválido para a Prancheta." } };
}
