/**
 * O VOCABULÁRIO FECHADO do escritor IA (Etapa 2, conserto 3; conserto 4; conserto 5 depois da revisão Sonnet r3 do
 * 2d9c3b65). Só código, sem IA nem React: o daemon, o Hub (rota da Prancheta) e a lente de fidelidade importam daqui.
 *
 * A regra (mesma lição da F1, `docs/learnings/2026-11-25-texto-de-ia-trecho-literal-nao-lista-negra.md`, e da nota
 * `docs/learnings/2026-11-25-citacao-e-a-frase-inteira-nao-um-trecho.md`): o que pode ser literal é literal, e o resto é
 * LISTA BRANCA, nunca lista negra.
 *   - A CITAÇÃO É A FRASE INTEIRA DO MATERIAL (conserto 5, decisão da coordenação): nunca um pedaço dela. Uma frase do
 *     material termina em `.`, `!`, `?` ou quebra de linha, ou é um item (cada texto do material é um item); dois-pontos e
 *     vírgula NÃO cortam. "Frete e instalação: não incluídos." só se cita inteira, com o "não" junto. Por construção, e
 *     não por lista de negações: nenhuma lista fecha "não", "apenas", "ninguém", "deixamos de", "salvo", "sujeito a".
 *   - `fraseDaCitacao`: a frase escrita traz TODAS as palavras da citação, na mesma ordem; só pode tirar artigo. Fora da
 *     citação só entram `FUNCIONAIS`.
 *   - `FUNCIONAIS`: artigos, preposições simples (e contrações) e "e". Nenhuma outra conjunção ("se", "quando", "mas",
 *     "até", "ou", "que" trocam o sentido), nenhum verbo, pronome, advérbio nem negação. A lista guarda a forma COM acento
 *     e a conferência também: "é" (verbo) não é "e" (conjunção), "à" não é "a".
 *   - `ROTULOS`: títulos de seção, CTA, título da proposta, escopo, entregáveis, necessidade, passos, campos, andamento e
 *     o fecho da resposta da demo vêm desta lista (com `{cidade}` e `{empresa}` trocados pelo cadastro). Não são alegação.
 * Sem flexão por radical: "atende" não é "atendemos".
 */

/** A forma de comparar: NFKC, minúsculas, sem acento e espaço único. */
export function dobrar(t: string): string {
  return t.normalize("NFKC").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** As palavras de um texto (letras e dígitos), já dobradas; o hífen separa ("pós-obra" = "pos", "obra"). */
export function palavrasDe(t: string): string[] {
  return dobrar(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/** As palavras em minúsculas COM acento (NFKC e depois NFC): para separar "é" de "e" antes de dobrar. */
const palavrasComAcento = (t: string): string[] => t.normalize("NFKC").normalize("NFC").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

const lista = (s: string) => s.trim().split(/\s+/);

/** Os artigos: a única palavra que a frase escrita pode TIRAR da citação. */
export const ARTIGOS: ReadonlySet<string> = new Set(lista("o a os as um uma uns umas"));

/** A lista FECHADA do que pode ficar fora da citação: artigos, preposições simples (e contrações) e "e", com acento. */
export const FUNCIONAIS: ReadonlySet<string> = new Set([
  ...ARTIGOS,
  // preposições simples e contrações (sem "sem", "contra", "até", "sob", "sobre", "entre", "desde", "após": mudam o sentido)
  ...lista("de do da dos das em no na nos nas num numa nuns numas por pelo pela pelos pelas para pra pro com ao aos à às dum duma"),
  // a única conjunção
  "e",
]);

/** As palavras de conteúdo de um texto, na ordem e já dobradas: as que não estão em `FUNCIONAIS` (comparado com acento). */
export function palavrasDeConteudo(t: string): string[] {
  return palavrasComAcento(t).filter((p) => !FUNCIONAIS.has(p)).map(dobrar);
}

/** Letra ou dígito: o que NÃO pode encostar numa ponta do trecho. */
const encosta = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
/** A citação sem a pontuação das pontas (o ponto final da frase não precisa vir). */
const semPontas = (t: string) => dobrar(t).replace(/^[\s.!?;:,]+|[\s.!?;:,]+$/gu, "");

/**
 * `trecho` aparece LITERAL num dos `textos`, de limite de palavra a limite de palavra (letra ou dígito não encosta em
 * nenhuma ponta), na forma de comparar. Não atravessa dois textos. Vazio não é trecho.
 */
export function ehTrechoLiteral(trecho: string, textos: readonly string[]): boolean {
  const t = semPontas(trecho);
  if (!t) return false;
  for (const bruto of textos) {
    const m = dobrar(bruto);
    for (let i = m.indexOf(t); i >= 0; i = m.indexOf(t, i + 1)) {
      if (!encosta(m[i - 1]) && !encosta(m[i + t.length])) return true;
    }
  }
  return false;
}

/** A forma de comparar FRASES INTEIRAS: NFKC/NFC, minúsculas, espaço único, sem a pontuação das pontas; o acento fica. */
const formaDaFrase = (t: string) => t.normalize("NFKC").normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim().replace(/^[\s.!?;:,]+|[\s.!?;:,]+$/gu, "");

/**
 * As abreviações que NÃO cortam a frase (ajustes da r4, item c): lista FECHADA, comparada em minúsculas com acento e com
 * o "º" (o NFKC o trocaria por "o" e "nº" viraria "no"). "p. ex." = "p" + "ex".
 */
export const ABREVIACOES: ReadonlySet<string> = new Set(lista("ex p dr dra drs dras sr sra srs sras n nº etc ltda av r prof profa cia"));

/**
 * As frases de um texto, cruas (com a pontuação): corta em `.`, `!` e `?` seguidos de espaço e em quebra de linha.
 * Dois-pontos e vírgula não cortam; reticências ("..." e "…") também não (item a da r4: "obras comerciais... somente com
 * contrato" é UMA frase); nem o ponto de uma abreviação de `ABREVIACOES` (item c).
 */
export function partirEmFrases(t: string): string[] {
  const out: string[] = [];
  for (const linha of t.split(/\n+/u)) {
    let ini = 0;
    for (const m of linha.matchAll(/[.!?…]+(?=\s)/gu)) {
      const p = m[0], fim = m.index + p.length;
      if (p.includes("…") || p.includes("..")) continue;
      const antes = /([\p{L}\p{N}º]+)$/u.exec(linha.slice(ini, m.index))?.[1];
      if (p === "." && antes && ABREVIACOES.has(antes.normalize("NFC").toLowerCase())) continue;
      out.push(linha.slice(ini, fim));
      ini = fim;
    }
    out.push(linha.slice(ini));
  }
  return out.map((f) => f.trim()).filter(Boolean);
}

/** Unidade que termina em reticências: o scraper cortou o texto ali, e o pedaço não é frase inteira (bio e site, F1 e F2). */
export const CORTADA = /(?:\.{2,}|…)\s*$/u;

/** Frase que termina em "?" (item b da r4): pergunta do material nunca é citável (nem de título do herói). */
export const ehPergunta = (f: string): boolean => /\?[\s"'”»)]*$/u.test(f.trim());

/** As frases CITÁVEIS de um texto do material, na forma de comparar: `partirEmFrases` sem as perguntas. */
export const frasesDoTexto = (t: string): string[] => partirEmFrases(t).filter((f) => !ehPergunta(f)).map(formaDaFrase).filter(Boolean);

/** O que se acha da citação no material: vale (é uma frase inteira dele), não está, atravessa duas frases ou é só um trecho. */
export type CitacaoNoMaterial = "ok" | "nao_literal" | "duas_frases" | "trecho" | "pergunta";

/**
 * A citação conferida: é, IGUAL (com acento; sem diferença de maiúscula, espaço ou pontuação das pontas), UMA FRASE
 * INTEIRA de um texto do material. Se não é, diz por quê: atravessa o ponto de duas frases, é só um pedaço de uma frase
 * (`ehTrechoLiteral`), ou não está.
 */
export function citacaoNoMaterial(trecho: string, textos: readonly string[]): CitacaoNoMaterial {
  const t = formaDaFrase(trecho);
  if (!t) return "nao_literal";
  if (textos.some((bruto) => frasesDoTexto(bruto).includes(t))) return "ok";
  if (textos.some((bruto) => partirEmFrases(bruto).some((f) => ehPergunta(f) && formaDaFrase(f) === t))) return "pergunta";
  if (!ehTrechoLiteral(trecho, textos)) return "nao_literal";
  return /[.!?]\s|\n/u.test(t) ? "duas_frases" : "trecho";
}

/** A frase escrita contra a citação: `ok`, ou as palavras que sobram fora dela e as que faltam. */
export type FraseDaCitacao = { ok: true } | { ok: false; fora: string[]; faltando: string[] };

/**
 * A frase escrita é a citação: todas as palavras dela, na mesma ordem, podendo só TIRAR artigo; e o que a frase tiver
 * além disso só pode ser `FUNCIONAIS` (artigo, preposição simples ou "e"). Comparado com acento.
 */
export function fraseDaCitacao(frase: string, citacao: string): FraseDaCitacao {
  const daFrase = palavrasComAcento(frase);
  const exigidas = palavrasComAcento(citacao).filter((p) => !ARTIGOS.has(p));
  const fora: string[] = [];
  let j = 0;
  for (const p of daFrase) {
    if (j < exigidas.length && p === exigidas[j]) j += 1;
    else if (!FUNCIONAIS.has(p)) fora.push(p);
  }
  const faltando = exigidas.slice(j);
  return fora.length || faltando.length ? { ok: false, fora: [...new Set(fora)], faltando: [...new Set(faltando)] } : { ok: true };
}

/**
 * Rótulos de interface conhecidos. NÃO é mais lista fechada (TUDO IA, dono 25/11): os rótulos das peças são escritos pela
 * IA e conferidos pela trava (`conferirRotulo` em `escrito.ts`). Isto só serve à fidelidade (`ehCadastro`: rótulo que
 * nomeia ou convida não é alegação) e ao caminho sem site. `{cidade}` e `{empresa}` são trocados pelo cadastro do lead.
 */
export const ROTULOS = {
  titulo_sobre: ["Sobre nós", "Sobre a empresa", "Quem somos"],
  titulo_cidade: ["Atendimento em {cidade}", "A cidade"],
  titulo_servicos: ["Nossos serviços", "Serviços"],
  titulo_destaques: ["Destaques", "Trabalhos", "Projetos"],
  titulo_depoimentos: ["Depoimentos", "Quem já contratou", "O que dizem os clientes"],
  cta: ["Falar com a equipe", "Pedir orçamento", "Fale conosco", "Enviar mensagem", "Agendar horário"],
  proposta: ["Proposta para {empresa}", "Proposta de site para {empresa}"],
  escopo: ["Site novo", "Página inicial", "Atendimento pelo WhatsApp", "Agenda online", "Orçamento online", "Página de links", "Conteúdo do site"],
  entregaveis: [
    "Página inicial", "Botão de contato no topo", "Seção de serviços", "Seção sobre a empresa", "Seção de depoimentos",
    "Seção de atendimento na cidade", "Página leve no celular", "Versão para celular", "Agente de atendimento no WhatsApp",
    "Respostas às perguntas mais comuns", "Agenda online", "Confirmação do agendamento", "Formulário de orçamento",
    "Acompanhamento do pedido", "Página de links",
  ],
  necessidade: ["Atendimento pelo WhatsApp", "Agenda online", "Orçamento online", "Site novo", "Horário de atendimento"],
  passos: ["Escolha o serviço", "Escolha o dia", "Escolha o horário", "Informe seus dados", "Confirme o agendamento", "Revise o pedido", "Confirme o pedido"],
  campos: ["Nome", "Cidade", "Serviço", "Medidas", "Fotos do local", "Observações", "Melhor horário para contato"],
  andamento: ["Pedido recebido", "Em análise", "Orçamento enviado", "Visita agendada", "Pedido aprovado"],
  // o fecho da resposta do agente na demo (conserto 5): junto de uma frase do material, nunca no lugar dela
  resposta: ["Olá! Obrigado pela mensagem.", "Posso ajudar com mais alguma dúvida?", "Vou chamar alguém da equipe para continuar.", "Fique à vontade para perguntar."],
} as const satisfies Record<string, readonly string[]>;
export type TipoDeRotulo = keyof typeof ROTULOS;

/** Os rótulos de um tipo, com `{cidade}` e `{empresa}` já trocados (sem cidade, o rótulo com `{cidade}` não vale). */
export function rotulosDe(tipo: TipoDeRotulo, lead: { cidade?: string | null; empresa?: string | null }): string[] {
  return ROTULOS[tipo].flatMap((r) => {
    if (r.includes("{cidade}") && !lead.cidade) return [];
    if (r.includes("{empresa}") && !lead.empresa) return [];
    return [r.replace("{cidade}", lead.cidade ?? "").replace("{empresa}", lead.empresa ?? "")];
  });
}

/** `texto` é um dos rótulos do tipo (na forma de comparar, sem a pontuação das pontas). */
export function rotuloValido(tipo: TipoDeRotulo, texto: string, lead: { cidade?: string | null; empresa?: string | null }): boolean {
  const t = semPontas(texto);
  return rotulosDe(tipo, lead).some((r) => semPontas(r) === t);
}
