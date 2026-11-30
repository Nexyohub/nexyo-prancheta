import { celularDoPiloto } from "@/lib/piloto/elegibilidade";
import { perfilDeRede } from "@/lib/descobrir/redes";
import { SEGMENTO_LABEL } from "@/lib/crm/types";
import { exigirSemContato } from "./contato";
import { nomeDeExibicao } from "./nome";

/**
 * A peça "Diagnóstico da presença" (`/p/<token>/presenca`): o que o pacote mostra no lugar da demonstração quando o lead
 * não tem site. Checklist FECHADO, só com o que a prospecção já mediu: site próprio, link na bio, WhatsApp público, e-mail
 * público e faixa de seguidores. Cada item traz uma frase fixa de "o que isso muda", escrita aqui em constante.
 *
 * O que NUNCA entra: texto da bio (ela é lida só para o booleano "tem URL"), número que não seja a faixa, preço, promessa
 * de resultado, foto ou post do perfil. WhatsApp e e-mail viram sim/não; o número e o endereço não saem daqui.
 */

export const ITENS_DA_PRESENCA = ["site", "link_na_bio", "whatsapp", "email", "seguidores"] as const;
export type ItemDaPresenca = (typeof ITENS_DA_PRESENCA)[number];

/** Faixas fixas de seguidores (limite superior exclusivo). A última não tem teto. */
export const FAIXAS_DE_SEGUIDORES = [
  { id: "ate_1mil", rotulo: "até 1 mil", ate: 1_000 },
  { id: "1_a_10mil", rotulo: "1 a 10 mil", ate: 10_000 },
  { id: "10_a_50mil", rotulo: "10 a 50 mil", ate: 50_000 },
  { id: "50mil_ou_mais", rotulo: "50 mil ou mais", ate: Infinity },
] as const;
export type FaixaDeSeguidores = (typeof FAIXAS_DE_SEGUIDORES)[number];

export function faixaDeSeguidores(n: number | null | undefined): FaixaDeSeguidores | null {
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return null;
  return FAIXAS_DE_SEGUIDORES.find((f) => n < f.ate) ?? null;
}

/** O rótulo de cada item. NÃO há mais frase fixa de "o que isso muda": o item mostra só o estado medido; frases da bio ficam no bloco "O que a bio diz" (`direcao.citacoes`). */
export const TEXTO_DOS_ITENS: Record<ItemDaPresenca, { rotulo: string }> = {
  site: { rotulo: "Site próprio" },
  link_na_bio: { rotulo: "Link na bio" },
  whatsapp: { rotulo: "WhatsApp público" },
  email: { rotulo: "E-mail público" },
  seguidores: { rotulo: "Tamanho do perfil" },
};

/**
 * O estado de cada item. Lemos só a bio e o cadastro, NUNCA os botões de contato do perfil (WhatsApp, e-mail, ligar):
 * por isso WhatsApp e e-mail sem dado dizem "Não encontrado na bio", e não que o perfil não os tem.
 */
export const ESTADO_DO_ITEM = { sim: "Identificado", nao: "Não identificado", naoNaBio: "Não encontrado na bio" } as const;
export function estadoDoItem(id: ItemDaPresenca, tem: boolean, faixa?: string): string {
  if (id === "seguidores") return faixa ? `${faixa} seguidores` : ESTADO_DO_ITEM.nao;
  if (tem) return ESTADO_DO_ITEM.sim;
  return id === "whatsapp" || id === "email" ? ESTADO_DO_ITEM.naoNaBio : ESTADO_DO_ITEM.nao;
}

/** O que a prospecção sabe do lead e a peça usa. Só booleanos e a contagem de seguidores: nada de texto livre. */
export type FatosDePresenca = {
  nome: string; handle: string; segmento: string | null; seguidores: number | null;
  temSite: boolean; linkNaBio: boolean; whatsappPublico: boolean; emailPublico: boolean;
};

export type ItemDoDiagnostico = {
  id: ItemDaPresenca; rotulo: string; tem: boolean;
  /** Só no item "seguidores": o rótulo da faixa. */
  faixa?: string;
};
export type Presenca = {
  versao: 1; nome: string; handle: string; segmento: string | null;
  faixa: { id: string; rotulo: string } | null; itens: ItemDoDiagnostico[];
};

/** URL na bio: com esquema, com www ou com domínio de TLD comum. A bio em si é descartada. */
const URL_NA_BIO = /(?:https?:\/\/|www\.)\S+|(?<![@\w.-])[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|br|bio|link|me|co|ai|to|cc|io|app|net|org|ee|ly|page|site)(?![a-z0-9])/i;
export const temUrlNaBio = (bio: string | null | undefined): boolean => URL_NA_BIO.test(bio ?? "");

/** Segmento só se for da lista fechada do CRM; senão, omitido. */
export const rotuloDoSegmento = (segmento: string | null | undefined): string | null =>
  segmento && Object.hasOwn(SEGMENTO_LABEL, segmento) ? SEGMENTO_LABEL[segmento] : null;

export type LeadDosFatos = { nome: string; segmento: string; instagram: string | null; site_url: string | null; bio: string | null };
/** O que `hub_pacote_lead` não traz (telefone, e-mail, seguidores) e o chamador lê do cadastro do lead. */
export type ContatosDosFatos = { seguidores: number | null; telefone: string | null; email: string | null };

/**
 * Os fatos a partir do cadastro. `null` = lead sem perfil de Instagram válido (sem @ não há peça). Telefone e e-mail
 * entram só para virar booleano; o texto da bio, só para o booleano de URL.
 */
export function fatosDoLead(lead: LeadDosFatos, c: ContatosDosFatos): FatosDePresenca | null {
  const perfil = perfilDeRede({ instagram: lead.instagram, site_url: null });
  if (!perfil || perfil.rede !== "instagram" || /^(osm-|busca-)/i.test(perfil.alvo)) return null;
  return {
    nome: lead.nome, handle: perfil.alvo, segmento: lead.segmento, seguidores: c.seguidores,
    temSite: (lead.site_url ?? "").trim().length > 0, linkNaBio: temUrlNaBio(lead.bio),
    whatsappPublico: celularDoPiloto(c.telefone) !== null, emailPublico: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((c.email ?? "").trim()),
  };
}

export function montarPresenca(f: FatosDePresenca): Presenca {
  const nome = nomeDeExibicao(f.nome);
  if (!nome) throw new Error("presença: o lead não tem nome");
  const faixa = faixaDeSeguidores(f.seguidores);
  const tem: Record<ItemDaPresenca, boolean> = {
    site: f.temSite, link_na_bio: f.linkNaBio, whatsapp: f.whatsappPublico, email: f.emailPublico, seguidores: faixa !== null,
  };
  const itens = ITENS_DA_PRESENCA.map((id): ItemDoDiagnostico => ({
    id, rotulo: TEXTO_DOS_ITENS[id].rotulo, tem: tem[id],
    ...(id === "seguidores" && faixa ? { faixa: faixa.rotulo } : {}),
  }));
  const presenca: Presenca = {
    versao: 1, nome, handle: f.handle, segmento: rotuloDoSegmento(f.segmento),
    faixa: faixa ? { id: faixa.id, rotulo: faixa.rotulo } : null, itens,
  };
  exigirSemContato(presenca, "presença");
  return presenca;
}

/** Resumo determinístico para a revisora: texto curto e fechado, sem nada que o lead tenha escrito. */
export function resumoDaPresenca(p: Presenca): string {
  const itens = p.itens.map((i) => `${i.rotulo.toLowerCase()}: ${i.id === "seguidores" ? (i.faixa ?? "não identificada") : i.tem ? "sim" : i.id === "whatsapp" || i.id === "email" ? "não encontrado na bio" : "não"}`).join("; ");
  return `Diagnóstico da presença de @${p.handle} (página pública em modelo fechado; os dados vêm só da bio e do cadastro, os botões de contato do perfil não foram lidos): ${itens}. Cada item traz uma frase fixa do que muda, sem texto da bio, sem número fora da faixa de seguidores, sem preço e sem promessa de resultado.`;
}
