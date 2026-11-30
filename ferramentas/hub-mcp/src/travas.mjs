// Travas literais do dono que valem também para a Aurora (24/11). Ficam aqui, num lugar só, porque são conferidas em três
// pontos: na leitura (o que sai da ferramenta), na proposta (o que o agente pode pedir) e na resposta final (o que a pessoa lê).
// O dash confere de novo na execução (nexyo-financeiro/lib/hub/leme-travas.ts): o MCP roda com a chave de serviço e não é a cerca final.

/** Leads criados antes do corte do piloto são "leads antigos" (mesmo corte de `hub_piloto_ao_vivo`, p_desde). */
export const CORTE_LEADS_ANTIGOS = "2026-11-23T03:00:00.000Z";

/** Por que este lead não pode receber nada que leve a contato. `null` = livre. Standby também segura o contato. */
export function bloqueioDoLead(l) {
  if (!l) return "lead_nao_encontrado";
  const tags = Array.isArray(l.tags) ? l.tags : [];
  if (tags.includes("backlog-330")) return "backlog-330";
  if (l.whatsapp_optout || l.email_optout) return "opt-out";
  const criado = Date.parse(l.created_at ?? "");
  if (!Number.isNaN(criado) && criado < Date.parse(CORTE_LEADS_ANTIGOS)) return "lead_antigo";
  if (tags.includes("standby")) return "standby";
  return null;
}

/** Canais que nunca saem sozinhos: a Aurora não aprova, não reagenda e não libera nada neles. */
export const CANAIS_SO_A_MAO = ["instagram", "linkedin"];

const CHAVE_SECRETA = /^(segredo|segredo_webhook|segredo_definido|token|senha|password|chave|chave_clique|api_?key|service_role|config|qr|provedor_msg_id|provedor_id)$/i;
const CHAVE_DE_CONTATO = /^(telefone|celular|phone|email|e_mail|para|numero|whatsapp_numero)$/i;

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
// Telefone: 8 a 13 dígitos com separador entre eles (espaço, NBSP, ponto, hífen, travessão, parêntese), com ou sem +55 e DDD
// — a regra de `hub_notif_mascarar` no banco, com teto de 13 dígitos (BR com 55). As âncoras impedem casar dentro de uuid,
// de hora (":" ou "." antes) e de número maior; datas (aaaa-mm-dd, dd-mm-aaaa, aaaa.mm.dd) ficam de fora.
const SEP = "[ \\u00a0().\\-\\u2013\\u2014]";
const TELEFONE = new RegExp(
  String.raw`(?<![\w\-:.–])(?!\d{4}[-.]\d{2}[-.]\d{2})(?!\d{2}[-.]\d{2}[-.]\d{4})\+?\(?\d(?:${SEP}*\d){7,12}\)?(?![\w\-–])`,
  "g",
);
// Preço: moeda (R$, US$, $) com número; número + k, mil, reais/real, por mês/mensal; parcelado (12x de 97); por extenso + mil/reais.
const NUM = String.raw`\d[\d.,]*`;
const EXTENSO = "(?:um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|quinze|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|duzent[oa]s|trezent[oa]s|quatrocent[oa]s|quinhent[oa]s|seiscent[oa]s|setecent[oa]s|oitocent[oa]s|novecent[oa]s)";
const PRECO = new RegExp(
  [
    String.raw`(?:R|US)?\s?\$\s?${NUM}(?:\s?(?:mil|k))?`,
    String.raw`\b${NUM}\s?k\b(?!\s*(?:seguidores|views|visualiza|leads|inscritos))`,
    String.raw`\b${NUM}\s?mil\b`,
    String.raw`\b${NUM}\s?(?:mil\s)?(?:reais|real)\b`,
    String.raw`\b${NUM}\s?(?:por\s+m[eê]s|ao\s+m[eê]s|\/\s?m[eê]s|mensais|mensal)\b`,
    String.raw`\b\d{1,2}\s?x\s?(?:de\s)?${NUM}`,
    String.raw`\b${EXTENSO}(?:\s+(?:e\s+)?${EXTENSO})*\s+(?:mil|reais|real)\b`,
  ].join("|"),
  "gi",
);

export const temEmail = (t) => new RegExp(EMAIL.source).test(String(t));
export const temTelefone = (t) => new RegExp(TELEFONE.source).test(String(t));
export const citaPreco = (t) => new RegExp(PRECO.source, "i").test(String(t));
/** Só os dígitos de cada telefone e cada e-mail (minúsculo) citados no texto: para conferir o que foi liberado. */
export const contatosNoTexto = (t) => [
  ...[...String(t).matchAll(new RegExp(TELEFONE.source, "g"))].map((m) => m[0].replace(/\D/g, "")),
  ...[...String(t).matchAll(new RegExp(EMAIL.source, "g"))].map((m) => m[0].toLowerCase()),
];
export const chaveDeContato = (v) => (String(v).includes("@") ? String(v).toLowerCase() : String(v).replace(/\D/g, ""));

export function mascararTexto(t) {
  return String(t).replace(EMAIL, "[e-mail omitido]").replace(TELEFONE, "[telefone omitido]").replace(PRECO, "[valor omitido]");
}

/** Limpa a saída de uma ferramenta: tira chave de segredo e de contato e mascara telefone, e-mail e preço no texto. */
export function sanear(x) {
  if (typeof x === "string") return mascararTexto(x);
  if (Array.isArray(x)) return x.map(sanear);
  if (x && typeof x === "object") {
    const r = {};
    for (const [k, v] of Object.entries(x)) {
      if (CHAVE_SECRETA.test(k) || CHAVE_DE_CONTATO.test(k)) continue;
      r[k] = sanear(v);
    }
    return r;
  }
  return x;
}

/**
 * O dono pediu o contato com todas as letras? Lido da pergunta do pedido (escrita pela pessoa, vinda do banco), nunca do
 * modelo. A palavra solta "contato" não conta ("reagenda o contato de X" não é pedido de telefone).
 */
export const pedidoPedeContato = (pergunta) =>
  /\b(telefone|celular|whats\s?app|zap|e-?mail|n[uú]mero)\b|\b(dados|meio|forma)s? de contato\b/i.test(String(pergunta ?? ""));

const semAcento = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** A pergunta cita este lead pelo nome? O contato liberado é o do lead que o dono nomeou, não qualquer um. */
export const perguntaCitaLead = (pergunta, nome) => {
  const n = semAcento(nome).trim();
  if (n.length < 2) return false;
  // Nome inteiro, com fronteira: "Joana" não cita "Ana".
  const esc = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`).test(semAcento(pergunta));
};
export const normalizarNome = (t) => semAcento(t).trim();
/** Dois contatos são o mesmo se um termina com o outro (com ou sem 55/DDD), com pelo menos 8 dígitos em comum. */
export const mesmoContato = (a, b) => (a.includes("@") || b.includes("@") ? a === b : Math.min(a.length, b.length) >= 8 && (a.endsWith(b) || b.endsWith(a)));
