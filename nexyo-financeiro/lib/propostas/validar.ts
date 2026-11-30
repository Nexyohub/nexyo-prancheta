import type { Achado, PropostaDoc } from "@/lib/hub/tipos";

export type ContextoValidacao = {
  provas: { case: string; fonte: string }[];
  achadosDoDiagnostico: Achado[];
};

export type ResultadoValidacao = { ok: true } | { ok: false; erros: string[] };

/** Caixa, acento e espaços repetidos não separam duas grafias do mesmo nome. */
const normalizar = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** `prazo` é texto obrigatório no documento: o rascunho nasce com esta marca e a publicação a recusa. Um literal só, usado pelo repositório e por aqui. */
export const PRAZO_A_DEFINIR = "A definir";

/** Começo do erro de achado sem respaldo: `marcasDoDoc` o usa para marcar o achado por posição. */
export const PREFIXO_ACHADO_SEM_RESPALDO = 'O achado "';

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
// Telefone por contagem de dígitos, SEM teto (lado seguro: um falso positivo bloqueia a publicação e o editor mostra o
// caminho; um falso negativo vaza telefone). Extrai cada corrida de dígitos com separadores (espaço, ponto, hífen,
// parênteses, barra, +) e, com 8 ou mais dígitos, marca. Só escapa a corrida que é INTEIRA um destes formatos isolados:
// data dd/mm/aaaa, data aaaa-mm-dd ou milhar com pontos ("1.250.000", o inteiro de um valor em R$; a vírgula quebra a
// corrida). Qualquer coisa colada a isso (um telefone depois da data) faz a corrida deixar de ser só a data.
// Aceitos como falso positivo: CNPJ, CEP, "Plano 2026-2027", "21.11.2026".
const SEQUENCIA_NUMERICA = /\d(?:[\d\s.()+/-]*\d)?/g;
const FORMATOS_ISOLADOS = [/^\d{2}\/\d{2}\/\d{4}$/, /^\d{4}-\d{2}-\d{2}$/, /^\d{1,3}(?:\.\d{3})+$/];

/** Traços, espaços e zero-width tipográficos (U+2011, U+2013, NBSP...) contam como os comuns; senão o separador esconde o número. */
function normalizarSeparadores(texto: string): string {
  return texto
    .normalize("NFKC")
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, "")
    .replace(/[\u2010-\u2015\u2212\ufe58\ufe63\uff0d]/g, "-")
    .replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, " ");
}

function ehTelefone(sequencia: string): boolean {
  if (FORMATOS_ISOLADOS.some((f) => f.test(sequencia))) return false;
  return sequencia.replace(/\D/g, "").length >= 8;
}

/** Verdadeiro se o texto traz telefone ou e-mail. A página pública e o documento recusam os dois. */
export function temDadoPessoal(bruto: string): boolean {
  const texto = normalizarSeparadores(bruto);
  if (EMAIL.test(texto)) return true;
  return (texto.match(SEQUENCIA_NUMERICA) ?? []).some(ehTelefone);
}

function varrer(valor: unknown, caminho: string, achou: (c: string) => void): void {
  if (typeof valor === "string") {
    if (temDadoPessoal(valor)) achou(caminho);
  } else if (Array.isArray(valor)) {
    valor.forEach((v, i) => varrer(v, `${caminho}[${i}]`, achou));
  } else if (typeof valor === "object" && valor !== null) {
    for (const [k, v] of Object.entries(valor)) varrer(v, caminho ? `${caminho}.${k}` : k, achou);
  }
}

/** Caminhos do documento com telefone ou e-mail (nunca o valor). */
export function caminhosComDadoPessoal(doc: unknown): string[] {
  const caminhos: string[] = [];
  varrer(doc, "", (c) => caminhos.push(c));
  return caminhos;
}

/**
 * O mesmo, para a proposta: `pecas` fica de fora da varredura (são caminhos com token nosso, já conferidos pelo formato em
 * `ehPecasDaProposta`; um token pode ter 8 dígitos seguidos e virar falso telefone).
 */
export function caminhosComDadoPessoalDaProposta(doc: unknown): string[] {
  if (typeof doc !== "object" || doc === null || Array.isArray(doc)) return caminhosComDadoPessoal(doc);
  const { pecas: _pecas, ...resto } = doc as Record<string, unknown>;
  return caminhosComDadoPessoal(resto);
}

/**
 * Regras de publicação que o tipo não carrega: case só com fonte, achado só com número medido, sem dado pessoal.
 * Pura: o contexto (provas e achados medidos) vem de quem chama.
 */
export function validarProposta(doc: PropostaDoc, ctx: ContextoValidacao): ResultadoValidacao {
  const erros: string[] = [];

  const comFonte = new Set(ctx.provas.filter((p) => p.fonte.trim() !== "").map((p) => normalizar(p.case)));
  for (const p of doc.provas) {
    if (p.fonte.trim() === "" || !comFonte.has(normalizar(p.case))) erros.push(`case sem fonte: ${p.case}`);
  }

  // Título, evidência e fonte têm que ser os de uma necessidade atual do lead: trocar qualquer um dos três é inventar achado.
  const par = (a: { titulo: string; evidencia: string; fonte: string }) => `${normalizar(a.titulo)}\u0000${normalizar(a.evidencia)}\u0000${normalizar(a.fonte)}`;
  const medidas = new Set(ctx.achadosDoDiagnostico.map(par));
  for (const a of doc.diagnostico) {
    if (!medidas.has(par(a))) erros.push(`${PREFIXO_ACHADO_SEM_RESPALDO}${a.titulo}" não confere com as necessidades atuais do lead. Atualize o diagnóstico.`);
  }

  if (doc.escopo.length === 0) erros.push("Preencha o escopo antes de publicar.");
  for (const e of doc.escopo) if (e.entregaveis.length === 0) erros.push(`Liste ao menos um entregável em "${e.nome}" antes de publicar.`);
  if (doc.investimento.itens.length === 0) erros.push("Preencha o investimento antes de publicar.");
  for (const i of doc.investimento.itens) if (!(i.valor > 0)) erros.push(`Informe um valor maior que zero em "${i.nome}" antes de publicar.`);
  if (normalizar(doc.prazo) === "" || normalizar(doc.prazo) === normalizar(PRAZO_A_DEFINIR)) erros.push("Preencha o prazo antes de publicar.");

  for (const c of caminhosComDadoPessoalDaProposta(doc)) erros.push(`dado pessoal no documento: ${c}`);

  return erros.length === 0 ? { ok: true } : { ok: false, erros };
}
