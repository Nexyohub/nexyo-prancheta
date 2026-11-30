import { citaPreco } from "@/lib/fluxo/negocio";
import { temDadoPessoal } from "@/lib/propostas/validar";
import { semContato } from "./contato";

/**
 * O conteúdo do site atual do lead, lido do HTML da página inicial. Desde 24/11 (opção b) o texto NÃO vai para as seções
 * do site proposto; a leitura serve ao aviso de domínio estacionado e às divergências da bio (Hub).
 *
 * Leitor linear de tags (o dash roda num Worker, sem DOM): percorre o HTML uma vez com `indexOf`, sem regex sobre o
 * documento inteiro, e corta em blocos. Abrir um bloco (p, li, títulos, div...) fecha o anterior, então `<p>`/`<li>`
 * sem fechamento não engolem o resto da página. O teto (`TETO_DO_HTML`) conta só o que se lê de fato: o conteúdo bruto
 * pulado (SVG embutido, script, style) e comentário não gastam o teto (a Giros, 25/11, tinha 317 KB de SVG antes do
 * primeiro parágrafo). O HTML recebido é cortado em `TETO_DO_HTML_BRUTO`, o mesmo teto de bytes da busca.
 *
 * Fica de fora: script/style/svg/iframe, cabeçalho, rodapé, aside, nav, formulário, banner de cookie/LGPD (por tag, por
 * `role` e por class/id), crédito de agência ("Desenvolvido por", "©"), seção de política/contato/depoimentos/blog/
 * notícias/carreira, Lorem ipsum, nome de equipe em lista e todo trecho com telefone, e-mail, CPF, CNPJ ou registro
 * profissional (`semDadoPessoal`). Cada seção leva a fonte. Texto é copiado, nunca reescrito.
 */

export const TETO_DO_HTML = 300_000;
/** Teto do HTML recebido, contando o que se pula (= `TETO_BYTES` da busca do site). */
export const TETO_DO_HTML_BRUTO = 3_000_000;

export type SecaoDoSiteAtual = { titulo: string; chamada: string | null; paragrafos: string[]; itens: string[]; fonte: string };
export type ConteudoDoSite = {
  fonte: string; secoes: SecaoDoSiteAtual[]; local: { cidade: string; uf: string } | null; texto: string;
  /** Página de domínio estacionado, vencido ou "em construção": não há site para recriar. */
  estacionado: boolean;
};

// ─── Dado pessoal além de telefone e e-mail ─────────────────────────────────

const CPF = /(?<!\d)\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?!\d)/;
const CNPJ = /(?<!\d)\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}(?!\d)/;
const REGISTRO = /\b(?:OAB|CRM|CRO|CREA|CRP|CRN|CRF|CREFITO|CAU|CRC|COREN|CRMV|CRBM|CREF|CRECI)\b\s?[-/]?\s?(?:[A-Z]{2})?\s?[-/nº°.:]{0,3}\s?\d/;

/** O texto, ou `null` quando traz telefone, e-mail, CPF, CNPJ ou registro profissional (de pessoa) ou está vazio. */
export function semDadoPessoal(v: unknown): string | null {
  const t = semContato(v);
  return t && !CPF.test(t) && !CNPJ.test(t) && !REGISTRO.test(t) ? t : null;
}

/**
 * O texto lido que se guarda do site atual: sem dado pessoal pela régua daqui E pela da revisora (`temDadoPessoal`,
 * 8+ dígitos numa corrida) e sem preço (`citaPreco`). Desde 24/11 (opção b) nada disto vai para as seções do site
 * proposto: só o estacionado, a fonte e as divergências da bio (para o Hub) saem da leitura.
 */
export function publicavel(v: unknown): string | null {
  const t = semDadoPessoal(v);
  return t && !temDadoPessoal(t) && !citaPreco(t) ? t : null;
}

// ─── Leitor de blocos ────────────────────────────────────────────────────────

type Tag = "h1" | "h2" | "h3" | "h4" | "p" | "li";
type Bloco = { tag: Tag; texto: string; fora: boolean; endereco: boolean };

/** Conteúdo bruto: pula até o fechamento, sem olhar dentro. */
const BRUTO = new Set(["script", "style", "noscript", "template", "textarea", "svg", "iframe", "object", "select", "button", "canvas", "math", "video", "audio"]);
const VAZIAS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
/** Contêiner que não é conteúdo do negócio. */
const CONTEINER_FORA = new Set(["footer", "header", "aside", "nav", "form", "dialog"]);
const ATRIBUTO_FORA = /cookie|consent|lgpd|gdpr|copyright|credito|creditos|credits|newsletter|popup|modal|rodape|footer|navbar/i;
const RAIZ = new Set(["html", "body", "main"]);
const ROLE_FORA = /^(contentinfo|banner|navigation|dialog|alertdialog)$/i;
const BLOCO = new Set(["p", "li", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "dd", "dt", "td", "th", "address", "div", "section", "article", "main", "ul", "ol", "table", "tr", "figure", "figcaption", "header", "footer", "aside", "nav", "form", "dialog", "body"]);

const ENTIDADES: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", ordm: "º", ordf: "ª", ndash: "–", mdash: "—", laquo: "«", raquo: "»", copy: "©" };
function ponto(n: number): string {
  return Number.isInteger(n) && n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : " ";
}
function normalizar(bruto: string): string {
  return bruto
    .replace(/&#(\d{1,7});/g, (_, n) => ponto(Number(n)))
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, n) => ponto(parseInt(n, 16)))
    .replace(/&([a-z]{2,8});/gi, (m, n) => ENTIDADES[n.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .replace(/ ([,.;:!?])/g, "$1")
    .trim()
    // capitular separada do resto da palavra ("C ontamos")
    .replace(/^([A-ZÀ-Ú]) ([a-zà-ú])/, "$1$2");
}

function atributo(raw: string, nome: string): string {
  const m = new RegExp(`\\b${nome}\\s*=\\s*("[^"]{0,400}"|'[^']{0,400}'|[^\\s>]{1,400})`, "i").exec(raw);
  return m ? m[1].replace(/^["']|["']$/g, "") : "";
}

function lerBlocos(html: string): Bloco[] {
  const doc = html.slice(0, TETO_DO_HTML_BRUTO);
  // só ASCII em minúscula: `toLowerCase` muda o tamanho de "İ" e desalinharia os índices de `baixo` com `doc`
  const baixo = doc.replace(/[A-Z]+/g, (c) => c.toLowerCase());
  const n = doc.length;
  const blocos: Bloco[] = [];
  const fora: { nome: string; n: number }[] = [];
  let endereco = 0;
  let buf = "";
  let tipo: Tag = "p";
  const fechar = () => {
    const t = normalizar(buf);
    buf = "";
    if (t) blocos.push({ tag: tipo, texto: t.slice(0, 2000), fora: fora.length > 0, endereco: endereco > 0 });
  };
  let i = 0;
  let pulado = 0;
  while (i < n && i - pulado < TETO_DO_HTML) {
    const lt = doc.indexOf("<", i);
    if (lt === -1) { buf += doc.slice(i); break; }
    buf += doc.slice(i, lt);
    if (doc.startsWith("<!--", lt)) {
      const fim = doc.indexOf("-->", lt + 4);
      const ate = fim === -1 ? n : fim + 3;
      pulado += ate - lt;
      i = ate;
      continue;
    }
    const gt = doc.indexOf(">", lt + 1);
    if (gt === -1) break;
    const raw = doc.slice(lt + 1, Math.min(gt, lt + 2000));
    i = gt + 1;
    const m = /^(\/?)([a-zA-Z][a-zA-Z0-9-]{0,30})/.exec(raw);
    if (!m) continue;
    const fecha = m[1] === "/";
    const nome = m[2].toLowerCase();
    if (!fecha && BRUTO.has(nome)) {
      const fim = baixo.indexOf(`</${nome}`, i);
      const gt2 = fim === -1 ? -1 : baixo.indexOf(">", fim);
      const ate = gt2 === -1 ? n : gt2 + 1;
      pulado += ate - i;
      i = ate;
      continue;
    }
    if (nome === "br") { buf += " "; continue; }
    if (BLOCO.has(nome)) fechar();
    if (!fecha) {
      tipo = nome === "h1" || nome === "h2" || nome === "h3" || nome === "h4" || nome === "p" || nome === "li" ? nome
        : nome === "h5" || nome === "h6" ? "h4" : BLOCO.has(nome) ? "p" : tipo;
      if (VAZIAS.has(nome) || raw.endsWith("/")) continue;
      const topo = fora[fora.length - 1];
      if (topo && topo.nome === nome) topo.n += 1;
      // html/body/main carregam classes do tema inteiro ("footer-sliding", "cookie-ok"): nunca excluem a página
      else if (CONTEINER_FORA.has(nome) || (!RAIZ.has(nome) && (ROLE_FORA.test(atributo(raw, "role"))
        || ATRIBUTO_FORA.test(`${atributo(raw, "class")} ${atributo(raw, "id")}`)))) fora.push({ nome, n: 0 });
      if (nome === "address") endereco += 1;
    } else {
      const topo = fora[fora.length - 1];
      if (topo && topo.nome === nome) { if (topo.n === 0) fora.pop(); else topo.n -= 1; }
      if (nome === "address" && endereco > 0) endereco -= 1;
      if (BLOCO.has(nome)) tipo = "p";
    }
  }
  fechar();
  return blocos;
}

// ─── Seções ──────────────────────────────────────────────────────────────────

/** Seção que não é o negócio apresentado: aviso legal, formulário, vaga, prova de terceiro com nome, conteúdo datado. */
const SECAO_FORA = /contato|fale conosco|denunc|pol[ií]tica|privacidade|lgpd|cookies|termos|carreira|trabalhe conosco|vagas|newsletter|login|^home$|^in[ií]cio$|depoimento|o que dizem|avalia[cç]|clientes dizem|blog|not[ií]cia|novidade|artigo|posts?\b|publica[cç][oõ]es|imprensa|na m[ií]dia|agenda|eventos/i;
const EQUIPE = /equipe|nosso time|^time$|s[óo]cios|corpo cl[ií]nico|profissionais|advogad[oa]s|especialistas|quem atende/i;
/** Ruído de formulário, captcha e crédito de agência que aparece em <p>. */
const RUIDO = /^\s*pular para o conte[uú]do|^\s*(skip|jump) to (the )?(main )?content|^\s*\d+\s*[+x*-]\s*\d+\s*=|please leave|leave this field|^\s*(sim|n[aã]o)(\s+(sim|n[aã]o))*\s*$|^enviar$|carregando/i;
const CREDITO = /desenvolvido por|criado (com|por)|site criado|feito com|powered by|©|\bcopyright\b|todos os direitos|direitos reservados|utiliza(mos)? cookies|usamos cookies|este site usa|aceitar cookies|\bwix\b|wordpress\.com/i;
/** Rótulo que reabre o conteúdo na página sem título, depois de um rótulo de seção fora. */
const ROTULO_DO_NEGOCIO = /sobre|quem somos|hist[oó]ri|servi[cç]o|projetos|trabalhos|portf[oó]lio|o que fazemos|solu[cç][oõ]es|produtos|especialidade|atua[cç][aã]o/i;
/** "“…” — Nome" (o formato de depoimento do material): na página sem título não há seção que o isole. */
const DEPOIMENTO_SOLTO = /^\s*[“"«][^”"»]{3,400}[”"»]\s*[—–-]/u;
const LOREM = /lorem ipsum|dolor sit amet|consectetur adipiscing/i;
const ESTACIONADO = /dom[ií]nio (est[aá] )?(à venda|a venda|expirado|vencido|suspenso)|this domain (is )?(for sale|may be for sale|has expired)|buy this domain|domain (is )?parked|parked (free|domain)|hospedagem (expirada|suspensa)|account (has been )?suspended|site em constru[cç][aã]o|p[aá]gina em constru[cç][aã]o|coming soon/i;

/** "HISTÓRICO" → "Histórico"; título já em caixa mista fica como está. */
function titulo(t: string): string {
  if (t !== t.toUpperCase()) return t;
  const baixo = t.toLocaleLowerCase("pt-BR");
  return baixo.charAt(0).toLocaleUpperCase("pt-BR") + baixo.slice(1);
}

// ─── Cidade: só de bloco de endereço ─────────────────────────────────────────

const UFS = "AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO";
const CIDADE_UF = new RegExp(`([A-ZÀ-Ú][a-zà-ú]{2,20}(?: (?:d[aeo]s? )?[A-ZÀ-Ú][a-zà-ú]{1,20}){0,3}) ?[|/,·•–-] ?(${UFS})(?![A-Za-z])( ?[^ ]{0,12})`, "g");
const CEP = /(?<!\d)\d{5}-?\d{3}(?!\d)/;
const TITULO_DE_ENDERECO = /endere[cç]o|onde estamos|localiza[cç][aã]o|como chegar|nosso escrit[oó]rio fica|visite/i;
const LOGRADOURO = /\b(rua|r\.|av\.|avenida|alameda|al\.|travessa|rodovia|estrada|pra[cç]a|largo)\s/i;

/**
 * Cidade e UF só de bloco que É endereço: dentro de `<address>`, sob um título de endereço, com CEP ou logradouro.
 * Depois da UF só pode vir separador ou CEP (registro "CRO-SC 12345" não vale). Mais de uma cidade = dúvida = nenhuma.
 */
function cidadeDoEndereco(blocos: Bloco[]): { cidade: string; uf: string } | null {
  const achadas = new Map<string, { cidade: string; uf: string }>();
  let sobEndereco = false;
  for (let k = 0; k < blocos.length; k++) {
    const b = blocos[k];
    if (b.tag !== "p" && b.tag !== "li") { sobEndereco = TITULO_DE_ENDERECO.test(b.texto); continue; }
    if (CREDITO.test(b.texto) || REGISTRO.test(b.texto)) continue;
    const vizinho = blocos[k - 1]?.texto ?? "";
    const ehEndereco = b.endereco || sobEndereco || CEP.test(b.texto) || LOGRADOURO.test(b.texto) || LOGRADOURO.test(vizinho);
    if (!ehEndereco) continue;
    for (const m of b.texto.slice(0, 300).matchAll(CIDADE_UF)) {
      const depois = m[3].trim();
      if (depois && !/^[|/,·•–-]/.test(depois) && !/^(CEP|Brasil)/i.test(depois) && !CEP.test(depois)) continue;
      const cidade = m[1].trim();
      if (LOGRADOURO.test(`${cidade} `) || /^(Centro|Bairro|Edif[ií]cio|Sala|Andar|Conjunto)$/i.test(cidade)) continue;
      achadas.set(`${cidade}|${m[2]}`, { cidade, uf: m[2] });
    }
  }
  return achadas.size === 1 ? [...achadas.values()][0] : null;
}

export function extrairConteudoDoSite(html: string, fonte: string): ConteudoDoSite {
  const blocos = lerBlocos(html);
  const dentro = blocos.filter((b) => !b.fora);
  const secoes: SecaoDoSiteAtual[] = [];
  const descartadas = new Set<SecaoDoSiteAtual>();
  // Página sem nenhum h1/h2/h3 (portfólio, página de um bloco só): o conteúdo vira UMA seção implícita, de título vazio,
  // com os mesmos filtros e SÓ com parágrafos: sem título não se separa menu de conteúdo, e lista solta numa página assim
  // é o menu fora de <nav> ("Quem somos", "Notícias", "Contato" na Giros). Título vazio não tem papel (`papelDaSecao`)
  // nem vira título no site proposto; no material, só os trechos contam. Página com título fica como sempre foi: o que
  // vem antes do 1º título continua de fora.
  const semTitulo = !dentro.some((b) => b.tag === "h1" || b.tag === "h2" || b.tag === "h3");
  let atual: SecaoDoSiteAtual | null = semTitulo ? { titulo: "", chamada: null, paragrafos: [], itens: [], fonte } : null;
  if (atual) secoes.push(atual);
  let pulando = false;
  for (const b of dentro) {
    const t = b.texto;
    if (semTitulo) {
      // sem título, o rótulo curto ("Depoimentos", "Trabalhe conosco", "Nossa equipe") faz o papel dele: fecha o que vem
      // depois até o próximo rótulo, com a mesma régua de seção fora. Chamada por h4 e depoimento não entram aqui.
      // rótulo desconhecido (um nome, "Série") não reabre: só um rótulo de conteúdo do negócio desliga o pulo
      if ((b.tag === "p" || b.tag === "h4") && t.length <= 40 && !/[.!?]$/.test(t)) {
        if (SECAO_FORA.test(t) || EQUIPE.test(t) || CREDITO.test(t)) pulando = true;
        else if (ROTULO_DO_NEGOCIO.test(t)) pulando = false;
      }
      if (b.tag === "h4" || DEPOIMENTO_SOLTO.test(t)) continue;
    }
    if (b.tag === "h1" || b.tag === "h2" || b.tag === "h3") {
      const limpo = publicavel(t);
      pulando = !limpo || limpo.length > 80 || SECAO_FORA.test(limpo) || CREDITO.test(limpo);
      atual = pulando ? null : { titulo: titulo(limpo!), chamada: null, paragrafos: [], itens: [], fonte };
      if (atual) secoes.push(atual);
      continue;
    }
    if (!atual || pulando) continue;
    if (LOREM.test(t)) { descartadas.add(atual); continue; }
    if (RUIDO.test(t) || CREDITO.test(t)) continue;
    const limpo = publicavel(t);
    if (!limpo) continue;
    if (b.tag === "h4") {
      if (!atual.chamada && atual.paragrafos.length + atual.itens.length <= 1 && limpo.length <= 160) atual.chamada = limpo;
      // h4 longo é texto corrido que o site pôs em título (acontece): entra como parágrafo.
      else if (limpo.length > 160 && !atual.paragrafos.includes(limpo)) atual.paragrafos.push(limpo);
      continue;
    }
    if (b.tag === "li") {
      if (semTitulo) continue;
      // equipe em lista = nomes de pessoas: não entra
      if (!EQUIPE.test(atual.titulo) && limpo.length <= 120 && !atual.itens.includes(limpo)) atual.itens.push(limpo);
    } else if (limpo.length >= 25 && !atual.paragrafos.includes(limpo)) atual.paragrafos.push(limpo);
  }
  const texto = dentro.map((b) => b.texto).join("\n");
  const validas = secoes.filter((s) => !descartadas.has(s) && (s.paragrafos.length > 0 || s.itens.length >= 2 || s.chamada !== null));
  // a seção implícita não conta como corpo: página estacionada sem título ("This domain may be for sale...") segue estacionada
  const corpo = validas.reduce((n, s) => n + (s.titulo ? s.paragrafos.length : 0), 0);
  const estacionado = ESTACIONADO.test(blocos.map((b) => b.texto).join("\n").slice(0, 20_000)) && corpo < 3;
  return {
    fonte,
    secoes: estacionado ? [] : validas,
    local: estacionado ? null : cidadeDoEndereco(blocos),
    texto,
    estacionado,
  };
}

/** Papel de cada seção lida no site proposto, pelo título. `null` = seção extra (equipe, estrutura...). */
export function papelDaSecao(t: string): "sobre" | "servicos" | null {
  if (/hist[oó]ri|sobre|quem somos|o escrit[oó]rio|a empresa|institucional|nossa trajet/i.test(t)) return "sobre";
  if (/atua[cç][aã]o|servi[cç]o|[áa]reas|especialidade|produto|card[áa]pio|solu[cç][oõ]es|o que fazemos/i.test(t)) return "servicos";
  return null;
}

export type Divergencia = { bio: string; site: string; fonte: string };

/**
 * Número da bio que o site contradiz ("mais de 50 anos" × "42 anos"): vale o site, e a divergência é sinalizada.
 * Compara só número seguido da mesma palavra de medida.
 */
export function divergenciasDaBio(bio: string | null, conteudo: ConteudoDoSite): Divergencia[] {
  const fora: Divergencia[] = [];
  const medida = /(?:mais de |cerca de |quase )?(\d{1,5}) (anos|clientes|unidades|lojas|profissionais|advogados|funcion[aá]rios)/gi;
  const doSite = [...conteudo.texto.slice(0, 50_000).matchAll(medida)];
  for (const m of (bio ?? "").slice(0, 2000).matchAll(medida)) {
    const unidade = m[2].toLowerCase();
    const noSite = doSite.find((s) => s[2].toLowerCase() === unidade);
    if (noSite && noSite[1] !== m[1]) fora.push({ bio: m[0], site: noSite[0], fonte: conteudo.fonte });
  }
  return fora;
}
