import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SEGMENTO_LABEL } from "@/lib/crm/types";
import { EXEMPLOS_SEM_SITE, pecasDoExemplo, type ExemploSemSite } from "./exemplos-sem-site";
import { BOTOES_DA_PAGINA_DE_LINKS } from "./links-bio";
import { ITENS_DA_PRESENCA } from "./presenca";
import {
  LIMITES_SEM_SITE, bioLimpa, canonico, lerDirecaoSemSite, segmentoDoRotulo, travasDoTexto, validarDirecaoSemSite, validarRetornoSemSite, unidadesCitaveisDaBio,
} from "./validar-direcao-sem-site.rota";

const [TATTOO, CONFEITARIA, FISIO] = EXEMPLOS_SEM_SITE;
const ctx = (e: ExemploSemSite, leitura = true) => ({ segmento: e.lead.segmento, leitura: leitura ? { nome: e.lead.nome, bio: e.lead.bio } : null });
const ctxRota = (e: ExemploSemSite) => ({ segmento: e.lead.segmento, leitura: { nome: e.lead.nome, bio: e.lead.bio } });
const com = (e: ExemploSemSite, mudanca: Record<string, unknown>) => ({ ...e.direcao, ...mudanca });
/** Explicações que citam a 1ª frase citável da bio dada (decisão (c)): para os testes que trocam a bio. */
const citando = (b: string | null) => unidadesCitaveisDaBio(b).slice(0, 1);
const motivos = (r: ReturnType<typeof validarDirecaoSemSite>) => (r.ok ? [] : r.motivos);
/** A régua de riqueza B (25/11) tem testes próprios (regua-riqueza.test.ts); aqui, onde a bio é curta de propósito, só as outras regras. */
const DA_REGUA = /^(material insuficiente|o bloco precisa de pelo menos|apresentação e bloco somam|apresentação vazia: a régua|o bloco repete a apresentação)/;
const foraDaRegua = (r: ReturnType<typeof validarDirecaoSemSite>) => motivos(r).filter((m) => !DA_REGUA.test(m));
const okForaDaRegua = (r: ReturnType<typeof validarDirecaoSemSite>) => foraDaRegua(r).length === 0;

describe("os limites seguem o que as páginas têm", () => {
  it("os 5 itens e os 3 botões são os dos montadores; o nome de cada segmento é o do CRM", () => {
    expect(LIMITES_SEM_SITE.itensDaPresenca).toEqual([...ITENS_DA_PRESENCA]);
    expect(LIMITES_SEM_SITE.botoesDeLinks).toEqual(BOTOES_DA_PAGINA_DE_LINKS.map((b) => b.id));
    for (const [chave, rotulo] of Object.entries(SEGMENTO_LABEL)) expect(LIMITES_SEM_SITE.segmentos[chave]?.nome, chave).toBe(rotulo);
    expect(Object.keys(LIMITES_SEM_SITE.segmentos).filter((k) => k !== "padrao").sort()).toEqual(Object.keys(SEGMENTO_LABEL).sort());
  });

  it("todo rótulo de toda lista passa nas travas do texto (sem preço, número, contato ou promessa)", () => {
    for (const [chave, s] of Object.entries(LIMITES_SEM_SITE.segmentos)) {
      for (const lista of [s.tituloPresenca, s.botaoInstagram, s.botaoContato, s.botaoServicos]) {
        expect(lista.length, chave).toBeGreaterThanOrEqual(2);
        for (const r of lista) expect(travasDoTexto(r), `${chave}: ${r}`).toEqual([]);
      }
    }
  });

  it("segmentoDoRotulo volta à chave; rótulo desconhecido ou nulo vira null", () => {
    expect(segmentoDoRotulo("Serviços com agenda")).toBe("servicos");
    expect(segmentoDoRotulo("Clínicas")).toBe("clinicas");
    expect(segmentoDoRotulo(null)).toBeNull();
    expect(segmentoDoRotulo("Qualquer coisa")).toBeNull();
  });
});

describe("validarDirecaoSemSite: o esquema", () => {
  it("as 3 direções dos exemplos passam, com e sem `origem`, e o contraste AA está medido", () => {
    for (const e of EXEMPLOS_SEM_SITE) {
      const r = validarDirecaoSemSite(e.direcao, ctx(e));
      expect(r.ok, `${e.chave}: ${motivos(r)}`).toBe(true);
      expect(validarDirecaoSemSite({ origem: "prancheta", ...e.direcao }, ctx(e)).ok).toBe(true);
    }
  });

  it("qualquer chave fora do esquema reprova (na raiz, no visual, nos rótulos)", () => {
    expect(motivos(validarDirecaoSemSite(com(TATTOO, { extra: 1 }), ctx(TATTOO)))).toContain("chave fora do esquema: extra");
    expect(validarDirecaoSemSite(com(TATTOO, { visual: { ...TATTOO.direcao.visual, extra: 1 } }), ctx(TATTOO)).ok).toBe(false);
    expect(validarDirecaoSemSite(com(TATTOO, { textos: { ...TATTOO.direcao.textos, extra: "x" } }), ctx(TATTOO)).ok).toBe(false);
    expect(validarDirecaoSemSite(com(TATTOO, { textos: { ...TATTOO.direcao.textos, botoes: { ...TATTOO.direcao.textos!.botoes, loja: "Ver a loja" } } }), ctx(TATTOO)).ok).toBe(false);
    expect(validarDirecaoSemSite(com(TATTOO, { origem: "outra" }), ctx(TATTOO)).ok).toBe(false);
    for (const x of [null, "texto", [], 3]) expect(validarDirecaoSemSite(x, ctx(TATTOO)).ok).toBe(false);
  });

  it("falta de chave reprova", () => {
    const { apresentacao: _a, ...semApresentacao } = TATTOO.direcao;
    expect(validarDirecaoSemSite(semApresentacao, ctx(TATTOO)).ok).toBe(false);
  });

  it("o visual segue as regras de `validarDirecaoVisual`: contraste AA, fonte da lista, layout da lista, hex", () => {
    const v = TATTOO.direcao.visual;
    expect(motivos(validarDirecaoSemSite(com(TATTOO, { visual: { ...v, paleta: { ...v.paleta, texto: "#2a2420" } } }), ctx(TATTOO))).join()).toContain("contraste AA");
    // 25/11: a fonte é livre (o daemon confere que carrega no Google Fonts); aqui só o formato do nome da família
    expect(validarDirecaoSemSite(com(TATTOO, { visual: { ...v, tipografia: { titulo: "Comic Neue", corpo: "Inter" } } }), ctx(TATTOO)).ok).toBe(true);
    for (const titulo of ["Inter; color:red", 'Inter", x', "inter", "", "A".repeat(3) + " b c d e f"]) expect(validarDirecaoSemSite(com(TATTOO, { visual: { ...v, tipografia: { titulo, corpo: "Inter" } } }), ctx(TATTOO)).ok, titulo).toBe(false);
    expect(validarDirecaoSemSite(com(TATTOO, { visual: { ...v, layout: "mosaico" } }), ctx(TATTOO)).ok).toBe(false);
    expect(validarDirecaoSemSite(com(TATTOO, { visual: { ...v, paleta: { ...v.paleta, acento: "vermelho" } } }), ctx(TATTOO)).ok).toBe(false);
    expect(validarDirecaoSemSite(com(TATTOO, { visual: undefined }), ctx(TATTOO)).ok).toBe(false);
  });

  it("a ordem dos itens e dos botões tem de ser uma permutação completa", () => {
    for (const ordemPresenca of [["site", "email"], ["site", "site", "email", "whatsapp", "seguidores"], ["site", "link_na_bio", "whatsapp", "email", "x"], "site"]) expect(validarDirecaoSemSite(com(TATTOO, { ordemPresenca }), ctx(TATTOO)).ok, JSON.stringify(ordemPresenca)).toBe(false);
    for (const blocosLinks of [["instagram"], ["instagram", "instagram", "contato"], ["instagram", "contato", "loja"]]) expect(validarDirecaoSemSite(com(TATTOO, { blocosLinks }), ctx(TATTOO)).ok, JSON.stringify(blocosLinks)).toBe(false);
  });

  it("o estilo do botão é de lista; os textos são da IA (a de outro lead também passa no código: quem julga a fidelidade é a revisora)", () => {
    expect(validarDirecaoSemSite(com(TATTOO, { estiloBotao: "gradiente" }), ctx(TATTOO)).ok).toBe(false);
    expect(validarDirecaoSemSite(com(TATTOO, { textos: FISIO.direcao.textos }), ctx(TATTOO)).ok).toBe(true);
    expect(validarDirecaoSemSite(com(TATTOO, { textos: { ...TATTOO.direcao.textos, botoes: { ...TATTOO.direcao.textos!.botoes, contato: "Compre agora" } } }), ctx(TATTOO)).ok).toBe(false);
  });
});

describe("a bio limpa (a única fonte do que a IA e a revisora leem)", () => {
  it("troca por ¦ cada token com dígito, @, cara de URL ou domínio; token sem letra vira o separador |; o resto fica", () => {
    const l = bioLimpa("Estúdio de tatuagem em Florianópolis. WhatsApp: 48 99999 / 0000 | oi@estudio.example | https://x.example/a | www.x.example | tracovivo.link | Aberto desde 2015 - sempre.");
    expect(l).toBe("Estúdio de tatuagem em Florianópolis. WhatsApp: ¦ ¦ | ¦ | ¦ | ¦ | ¦ | ¦ | Aberto desde ¦ | sempre.");
    expect(l).not.toMatch(/\d|@|https?:|\.example|\.link/);
  });
  it("dígitos de largura total, de outra escrita e e-mail com arroba de largura total saem", () => {
    const l = bioLimpa("Fale: ４８ ９９９９９ ００００, ٤٨ ९९, oi＠estudio.example, 1o. atendimento");
    expect(l).not.toMatch(/\p{Nd}|@|＠|\.example/u);
    expect(l).toContain("Fale:");
  });
  it("é idempotente, devolve null sem bio e tira caracteres de formato (ZWSP)", () => {
    const x = "Foto 48\u200b99999 e fam\u200bília. Agende";
    expect(bioLimpa(bioLimpa(x))).toBe(bioLimpa(x));
    expect(bioLimpa(x)).toBe("Foto ¦ e família. Agende");
    expect(bioLimpa(null)).toBeNull();
    expect(bioLimpa("")).toBe("");
  });
});

describe("apresentacao é uma FRASE CITÁVEL inteira da bio (decisão (1), 25/11; mesma regra do c3)", () => {
  const bio = TATTOO.lead.bio;
  // o bloco leva as outras frases da bio (régua B): o que se prova aqui é a apresentação
  const ap = (t: string, b: string | null = bio) => validarDirecaoSemSite(com(TATTOO, { apresentacao: t, citacoes: unidadesCitaveisDaBio(b).filter((u) => u !== t.trim()).slice(0, 4) }), { segmento: "servicos", leitura: { nome: TATTOO.lead.nome, bio: b } });

  it("frase citável inteira, de 20 a 160 caracteres, passa; os 3 exemplos passam", () => {
    expect(ap("Estúdio de tatuagem autoral em Florianópolis.").ok).toBe(true);
    expect(ap("Traço fino, fineline e blackwork.").ok).toBe(true);
    expect(ap("Atendimento com hora marcada, ambiente reservado e material descartável.").ok).toBe(true);
    for (const e of EXEMPLOS_SEM_SITE) expect(validarDirecaoSemSite(e.direcao, ctx(e)).ok, e.chave).toBe(true);
  });

  it("pedaço de frase, mesmo de limite a limite de palavra, reprova: só a frase inteira vale", () => {
    for (const t of ["tatuagem autoral em Florianópolis", "Estúdio de tatuagem autoral", "Traço fino, fineline e blackwork"]) {
      expect(ap(t).ok, t).toBe(false);
      expect(motivos(ap(t)).join(" | "), t).toContain("não é uma das frases citáveis da bio");
    }
  });

  it("o que a IA escreveria por conta própria reprova (cenários do Codex v4, v3 e v2)", () => {
    const outra = { nome: "Clínica Exemplo", bio: "Clínica de fisioterapia em Joinville. Consulta com agenda de segunda a quarta. Fotografia de família com peso artístico, fotografia real." };
    const f = (t: string) => validarDirecaoSemSite(com(FISIO, { apresentacao: t, citacoes: citando(outra.bio) }), { segmento: "clinicas", leitura: outra });
    for (const t of ["Quarta consulta em Joinville.", "Fotografia por um peso em Joinville.", "Ensaio por um real em Joinville.", "Mais de dez anos de clínica.", "Clínica de fisioterapia em Joinville, a melhor da região."]) {
      expect(motivos(f(t)).join(" | "), t).toContain("não é uma das frases citáveis da bio");
    }
  });

  it("caixa, pontuação, letra trocada ou frase que atravessa o ¦ reprovam", () => {
    for (const t of ["ESTÚDIO DE TATUAGEM AUTORAL EM FLORIANÓPOLIS.", "Estúdio de tatuagem autoral em Florianópolis!", "Estúdio de tatuagem autoral em Florianopolis.", "material descartável. Agenda no ¦", "Agenda no tracovivo.link"]) {
      expect(ap(t).ok, t).toBe(false);
    }
  });

  it("tamanho: frase citável com menos de 20 caracteres não serve de apresentação (serve no bloco)", () => {
    const b = "Bolos decorados. Confeitaria artesanal em Joinville.";
    expect(unidadesCitaveisDaBio(b)).toContain("Bolos decorados.");
    expect(motivos(ap("Bolos decorados.", b)).join()).toContain("precisa de 20 a 160");
    expect(okForaDaRegua(ap("Confeitaria artesanal em Joinville.", b))).toBe(true);
  });

  it("vazia reprova só pela régua de riqueza (B, 25/11); sem bio, nenhuma apresentação é frase da bio", () => {
    expect(motivos(ap("")).join()).toContain("apresentação vazia: a régua");
    expect(okForaDaRegua(ap("   "))).toBe(true);
    expect(ap("Estúdio de tatuagem autoral em Florianópolis.", null).ok).toBe(false);
    expect(foraDaRegua(ap("", null)).join()).not.toContain("apresenta");
    expect(validarDirecaoSemSite(com(TATTOO, { apresentacao: 5 }), ctx(TATTOO)).ok).toBe(false);
  });

  it("o trecho ainda passa pelas travas: bio com preço, promessa ou outra escrita reprova aquele trecho, a IA escolhe outro", () => {
    const b = "Fotografia de família em Joinville. Ensaio por um real, promoção do mês. Resultado garantido para você. Fotografia de família com peso artístico.";
    const f = (t: string) => validarDirecaoSemSite(com(TATTOO, { apresentacao: t, citacoes: citando(b) }), { segmento: "servicos", leitura: { nome: "Estúdio Lumi", bio: b } });
    expect(motivos(f("Ensaio por um real, promoção do mês.")).join()).toContain("preço");
    expect(motivos(f("Resultado garantido para você.")).join()).toContain("promete resultado");
    expect(okForaDaRegua(f("Fotografia de família em Joinville."))).toBe(true);
    const cir = "Fotografia de famíliа em Joinville.";
    expect(motivos(validarDirecaoSemSite(com(TATTOO, { apresentacao: cir }), { segmento: "servicos", leitura: { nome: "x", bio: cir } })).join()).toContain("alfabeto");
  });

  it("sem a leitura (a página não tem a bio) só confere forma, tamanho e travas", () => {
    expect(validarDirecaoSemSite(com(TATTOO, { apresentacao: "Texto qualquer de uma frase longa o bastante." }), ctx(TATTOO, false)).ok).toBe(true);
    expect(validarDirecaoSemSite(com(TATTOO, { apresentacao: "Estúdio de tatuagem por R$ 90 em Florianópolis." }), ctx(TATTOO, false)).ok).toBe(false);
  });
});

describe("travasDoTexto: preço, número, contato e promessa (cada classe com caso vermelho)", () => {
  const motivo = (t: string) => travasDoTexto(t).join(" | ");
  it("preço e moeda", () => {
    for (const t of ["por um real", "dois reais", "R$ 90", "R＄ ５０", "20%", "preço justo", "valor do ensaio", "um peso", "dólar", "euro", "centavos", "grátis", "gratuito", "desconto", "promoção", "oferta", "parcelas", "pix", "barato", "caro", "investimento", "custo baixo"]) expect(motivo(t), t).toContain("preço");
  });
  it("dígito de qualquer escrita e ordinal º ª °", () => {
    for (const t of ["desde 2015", "３ tatuadores", "٣ ensaios", "१० ensaios", "½ dia", "nº um", "1ª vez"]) expect(motivo(t), t).toContain("número");
  });
  it("numeral por extenso: zero a vinte, dezenas, cem, centenas, mil, milhão, ordinais, dúzia, dobro, triplo, metade", () => {
    for (const t of ["zero", "dois", "duas", "três", "dez", "onze", "quinze", "dezesseis", "dezenove", "vinte", "trinta", "noventa", "cem", "cento", "duzentos", "quinhentas", "mil", "milhão", "primeiro", "primeira", "segunda", "terceiro", "quarta", "quinto", "sexta", "sétimo", "oitava", "nona", "décimo", "décima", "dúzia", "meia dúzia", "dobro", "triplo", "metade", "um ano", "uma década"]) expect(motivo(t), t).toContain("número");
    expect(motivo("um estúdio com uma agenda")).toBe("");
  });
  it("contato: @, URL e domínio", () => {
    for (const t of ["oi@estudio", "https://x.example", "www.estudio", "estudio.com.br", "tracovivo.link"]) expect(motivo(t), t).toContain("telefone, e-mail ou endereço");
  });
  it("promessa de resultado", () => {
    for (const t of ["garantimos", "garantia total", "aumente as vendas", "dobre seu público", "triplique", "multiplicar clientes", "mais clientes", "mais vendas", "resultado", "sucesso", "lucro", "faturamento"]) expect(motivo(t), t).toContain("promete resultado");
  });
  it("depoimento, avaliação, prêmio, tempo de experiência, site novo e relatório", () => {
    for (const t of ["depoimentos", "clientes satisfeitos", "avaliação", "prêmio", "anos de experiência", "site novo", "relatório"]) expect(motivo(t), t).not.toBe("");
  });
  it("texto limpo passa", () => {
    expect(motivo("Estúdio de tatuagem autoral em Florianópolis.")).toBe("");
  });
  it("homóglifo e invisível: normalizados antes da trava", () => {
    expect(motivo("Pre\u200bço")).toContain("preço");
    expect(motivo("reaіs")).toBe(""); // a trava de alfabeto (foraDoAlfabeto) é quem barra o і ucraniano; aqui só as listas
  });
});

describe("citacoes: as travas do texto valem para cada frase do bloco (cada classe com caso vermelho)", () => {
  // Sem a leitura (como a página): só o formato e as travas; a conferência contra a bio tem bloco próprio (explicacao-citada.test).
  const ex = (_item: string, texto: unknown, e = TATTOO) => validarDirecaoSemSite(com(e, { citacoes: typeof texto === "string" ? [texto] : texto }), ctx(e, false));
  const semTrava = (item: string, texto: string) => foraDaRegua(ex(item, texto)).length === 0;
  const reprova = (texto: string, parte: string, item = "site") => {
    const r = ex(item, texto);
    expect(r.ok, texto).toBe(false);
    expect(motivos(r).join(" | "), texto).toContain("citacoes[0] ");
    expect(motivos(r).join(" | "), texto).toContain(parte);
  };

  it("as citações dos 3 exemplos passam; ficam normalizadas e na direção devolvida", () => {
    for (const e of EXEMPLOS_SEM_SITE) {
      const r = validarDirecaoSemSite(e.direcao, ctx(e));
      expect(r.ok, e.chave).toBe(true);
      if (r.ok) expect(r.direcao.citacoes).toEqual(e.direcao.citacoes);
    }
  });
  it("formato: lista de 0 a citacoesMax textos; vazia, repetida, não-texto ou mais que o teto reprovam", () => {
    for (const citacoes of ["texto", null, undefined, { a: 1 }, [3], ["a", "b", "c", "d", "e"]]) expect(validarDirecaoSemSite(com(TATTOO, { citacoes }), ctx(TATTOO, false)).ok, JSON.stringify(citacoes)).toBe(false);
    for (const v of ["", "   "]) expect(motivos(ex("x", v)).join(), String(v)).toContain("citacoes[0] vazia");
    expect(motivos(validarDirecaoSemSite(com(TATTOO, { citacoes: ["Traço fino.", "Traço fino."] }), ctx(TATTOO, false))).join()).toContain("citacoes[1] repetida");
    expect(motivos(validarDirecaoSemSite(com(TATTOO, { citacoes: [] }), ctx(TATTOO))).join()).toContain("o bloco precisa de pelo menos 3");
  });
  it("tamanho: no máximo 180 caracteres", () => {
    reprova(`Sem site próprio ${"o perfil fica preso ao feed ".repeat(8)}`, "máximo 180");
    expect(semTrava("site", "Sem site próprio, o portfólio fica só no feed.")).toBe(true);
  });
  it("alfabeto: só letras latinas e pontuação (outra escrita, invisível, símbolo e emoji reprovam; NFKC antes)", () => {
    for (const t of ["Sem site próprio, o perfil fіca preso", "Sem site\u200b próprio", "Sem site próprio 😀", "Sem site próprio <b>", "Sem site próprio ¦"]) reprova(t, "alfabeto");
  });
  it("dígito Unicode: ASCII, largura total, árabe-índico e devanágari", () => {
    for (const t of ["Há 3 anos o perfil", "Há ３ anos o perfil", "Há ٣ anos o perfil", "Há १० anos o perfil", "nº um do bairro"]) reprova(t, "número");
  });
  it("numeral por extenso: lista fechada e completa", () => {
    for (const n of ["zero", "dois", "duas", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "catorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa", "cem", "cento", "duzentos", "trezentas", "quinhentos", "mil", "milhão", "primeiro", "primeira", "segundo", "segunda", "terceiro", "terceira", "quarto", "quarta", "quinto", "quinta", "sexto", "sexta", "sétimo", "sétima", "oitavo", "oitava", "nono", "nona", "décimo", "décima", "dúzia", "meia dúzia", "dobro", "triplo", "metade"]) reprova(`O perfil tem ${n} caminhos para quem chega`, "número");
    expect(semTrava("site", "Um perfil com uma bio clara e um caminho para quem chega.")).toBe(true); // artigo não é numeral
  });
  it("preço e moeda: lista fechada", () => {
    for (const w of ["preço", "valor", "custo", "reais", "R$", "dólar", "euro", "peso", "centavo", "grátis", "gratuito", "desconto", "promoção", "oferta", "parcela", "pix", "barato", "caro", "investimento"]) reprova(`Sem site, o ${w} some do perfil`, "preço");
  });
  it("contato: @, URL e domínio", () => {
    for (const t of ["Escreva para oi@estudio e agende", "Veja https://estudio.example e agende", "Acesse www.estudio e agende", "Veja estudio.com.br e agende", "Agende em tracovivo.link agora"]) reprova(t, "telefone, e-mail ou endereço");
  });
  it("promessa de resultado: garant*, aument*, dobr*, tripl*, multiplic*, mais clientes, mais vendas, resultado, sucesso, lucro, faturamento", () => {
    for (const t of ["Garantimos que o perfil vira referência", "Isso vai aumentar a procura", "Para dobrar a procura do estúdio", "Para triplicar a procura", "Para multiplicar a procura", "O perfil atrai mais clientes", "O perfil gera mais vendas", "Traz resultado para o estúdio", "Leva ao sucesso do estúdio", "Aumenta o lucro do estúdio", "Eleva o faturamento do estúdio"]) reprova(t, "promete resultado");
  });
  it("Codex v5: os 3 exemplos reprovam (moeda e verbo de cobrança, ordinal, TLD)", () => {
    reprova("A consulta custa uma libra.", "preço");
    reprova("O vigésimo atendimento acontece aqui.", "número");
    reprova("Veja clinica.dev para conhecer o atendimento.", "telefone, e-mail ou endereço");
  });
  it("todo token com ponto entre letras reprova (x.y), de qualquer TLD", () => {
    for (const t of ["Veja clinica.dev hoje", "Acesse estudio.xyz hoje", "Veja a.b hoje", "Fotos.Agende hoje", "Veja estudio.museum hoje", "Veja estúdio.café hoje"]) reprova(t, "telefone, e-mail ou endereço");
    expect(semTrava("site", "Sem site próprio. O perfil fica preso ao feed, sem um lugar só do estúdio.")).toBe(true); // ponto seguido de espaço não é domínio
  });
  it("ordinais por padrão: -ésimo, -gésimo, -centésimo, milésimo e primeiro a décimo, femininos e plurais", () => {
    for (const w of ["vigésimo", "trigésima", "quadragésimo", "centésimo", "milésimo", "milionésima", "enésimo", "primeiros", "primeiras", "segundos", "terceiras", "quartos", "quintas", "sextos", "sétimas", "oitavos", "nonas", "décimos"]) reprova(`O ${w} atendimento acontece aqui`, "número");
  });
  it("moedas e verbos de cobrança fechados", () => {
    for (const w of ["libra", "libras", "iene", "ienes", "peso", "pesos", "franco", "francos", "rublo", "rublos", "bitcoin", "cripto", "criptomoeda", "custa", "custar", "custo", "cobra", "cobrar", "cobrança", "paga", "pagar", "pagamento", "investe", "investir", "mensalidade", "taxa", "tarifa", "orçamento grátis"]) reprova(`O estúdio ${w} no perfil`, "preço");
  });
  it("V6 (Opus): cobrança em qualquer tempo, gratuidade, romano, fração, escala, tempo e domínio escrito", () => {
    const preco = ["A consulta custou pouco.", "Quem pagou voltou.", "Cobrou justo.", "Quem investe em você.", "A consulta sai de graça.", "Use o cupom da casa."];
    for (const t of preco) reprova(t, "preço");
    const numero = ["Atendemos há XX anos na cidade.", "Século XXI no atendimento.", "Um terço dos clientes volta.", "Um quarto da turma volta.", "Meia dúzia de motivos.", "Um trilhão de motivos.", "Um bilhão de motivos.", "Milhar de fotos.", "Centenas de fotos.", "Dezenas de fotos.", "Atendemos em um minuto.", "Atendemos em uma hora.", "Atendemos em um dia."];
    for (const t of numero) reprova(t, "número");
    for (const t of ["Veja clinica . dev para conhecer.", "Veja clinica ponto dev agora.", "Veja clinica ponto com agora.", "Veja clinica ponto br agora.", "Veja clinica .com agora.", "Veja clinica. store agora."]) reprova(t, "telefone, e-mail ou endereço");
  });
  it("V7: palavra comum de segmento e sigla comercial NÃO reprovam (testes verdes)", () => {
    for (const t of ["Roda de pagode", "Joias em cobre", "Investigação particular", "Peças customizadas", "Moda GG e XL", "MIX de sabores", "Bandas de MC e DJ", "Estúdio de tatuagem VIP", "Pagina inicial do perfil", "Cobertura de eventos", "Custódia de obras"]) {
      expect(travasDoTexto(t), t).toEqual([]);
    }
  });
  it("V7: formas exatas continuam reprovando", () => {
    for (const w of ["custa", "custam", "custou", "custará", "custo", "custos", "custar", "cobra", "cobram", "cobrou", "cobrança", "cobrar", "paga", "pagam", "pagou", "pagamento", "pagar", "pague", "investe", "investimento", "investir", "investiu"]) {
      expect(travasDoTexto(`O estúdio ${w} no perfil`), w).toContain("cita preço, desconto ou valor");
    }
  });
  it("V7: romano reprova com quantidade/tempo ao lado ou isolado de valor 10+ só de I/V/X; XL, MIX, MC e VIP soltos passam", () => {
    for (const t of ["Atendemos há XX anos na cidade.", "Século XXI no atendimento.", "Edição XIV do evento.", "Fotos de XI vezes", "Perfil XX."]) {
      expect(travasDoTexto(t), t).toContain("cita número, em dígito ou por extenso");
    }
    for (const t of ["Moda GG e XL", "MIX de sabores", "Bandas de MC e DJ", "Tatuagem VIP"]) {
      expect(travasDoTexto(t), t).not.toContain("cita número, em dígito ou por extenso");
    }
  });
  it("V7: nenhum segmento, rótulo de segmento ou palavra comum deles reprova nas travas", async () => {
    const { SEGMENTO_LABEL } = await import("../crm/types");
    const textos = new Set<string>(Object.values(SEGMENTO_LABEL));
    for (const lista of Object.values(LIMITES_SEM_SITE.segmentos)) for (const v of Object.values(lista)) for (const r of Array.isArray(v) ? v : [v]) if (typeof r === "string") textos.add(r);
    for (const sg of Object.keys(SEGMENTO_LABEL)) textos.add(sg);
    for (const t of textos) expect(travasDoTexto(t), t).toEqual([]);
  });
  it("V8: toda conjugação regular de cobrar, pagar, custar e investir reprova (formas do Opus e mais)", () => {
    const formas = ["cobramos", "cobrava", "cobrado", "cobrada", "cobrados", "cobraremos", "cobrei", "cobraria", "cobrasse", "cobrarem", "cobrando", "cobres", "cobrai",
      "pagaremos", "pagamos", "pago", "pagos", "pagas", "pagando", "paguei", "paguem", "pagava", "pagáveis", "pagante", "pagantes", "pagarei", "pagaria", "pagasse", "pagues", "paguemos",
      "custarão", "custava", "custaria", "custando", "custeio", "custei", "custaram", "custasse", "custe", "custem",
      "investimos", "investido", "investia", "investiram", "investirei", "investiria", "investisse", "investindo", "invisto", "investes", "invista",
      "precinho", "valorzinho", "gratuidade", "gratuitamente"];
    for (const w of formas) {
      if (["cobres"].includes(w)) continue; // cobres = cobrir
      expect(travasDoTexto(`Nós ${w} sempre`), w).toContain("cita preço, desconto ou valor");
    }
    for (const w of ["cobre", "cobrem", "pagode", "pagão", "página", "investigação", "customizadas", "custódia"]) expect(travasDoTexto(`Joias em ${w} sempre`), w).not.toContain("cita preço, desconto ou valor");
  });
  it("V8: segmento comum passa (dia da semana, brinde, frete, Café Real, notas musicais) e preço continua reprovando", () => {
    for (const t of ["Segunda a sexta", "Atendemos de segunda a sexta", "Sexta-feira e sábado", "Terça à sexta", "Terça-feira", "Brindes personalizados", "Frete de mudança", "Café Real", "Notas musicais"]) {
      expect(travasDoTexto(t), t).toEqual([]);
    }
    for (const t of ["Consulta por real", "Planos a partir de real", "Tudo por R$ x", "Nota dez para o serviço", "Nota 10"]) expect(travasDoTexto(t).length, t).toBeGreaterThan(0);
    expect(travasDoTexto("Terça é a primeira consulta")).toContain("cita número, em dígito ou por extenso");
  });
  it("V9: brinde, frete e nota voltam às travas, com exceção só do uso de segmento", () => {
    for (const t of ["O frete é por nossa conta", "Leve um brinde", "Ganhe brindes", "Entrega sem frete", "Nota máxima no Google", "Frete grátis", "Fretamento de ônibus de graça"]) {
      expect(travasDoTexto(t).length, t).toBeGreaterThan(0);
    }
    for (const t of ["Brindes personalizados", "Frete de mudança", "Notas musicais", "Brindes corporativos", "Notas fiscais"]) expect(travasDoTexto(t), t).toEqual([]);
  });
  it("V9: terça parte reprova; custear em todas as formas; Geração X e Fase X passam", () => {
    expect(travasDoTexto("Terça parte dos clientes volta")).toContain("cita número, em dígito ou por extenso");
    for (const w of ["custear", "custeamos", "custeia", "custeiam", "custeei", "custeou", "custearemos", "custeie", "custeando", "custeado"]) {
      expect(travasDoTexto(`Nós ${w} tudo`), w).toContain("cita preço, desconto ou valor");
    }
    for (const t of ["Geração X", "Fase X", "Público da geração X"]) expect(travasDoTexto(t), t).toEqual([]);
  });
  it("V8: romano ao lado de turma, lote, nível, módulo, desde…; MMXX isolado reprova; XL, MIX, MC e VIP passam", () => {
    for (const t of ["Turma III", "Lote VII", "Nível VI", "Módulo IV", "Desde MMXX", "Fase II", "Etapa V", "Volume IX", "Ano XX", "Edição III", "Em MMXX", "Fundado em MCMXC"]) {
      expect(travasDoTexto(t), t).toContain("cita número, em dígito ou por extenso");
    }
    for (const t of ["Moda XL", "MIX de sabores", "Bandas de MC", "Tatuagem VIP"]) expect(travasDoTexto(t), t).toEqual([]);
  });
  it("V6: sigla comum e romano inválido NÃO reprovam", () => {
    for (const t of ["Fotos em PNG e PDF no perfil.", "O estúdio fica no centro da cidade.", "Sem site próprio. Um lugar só do estúdio.", "A página do perfil é do estúdio.", "Tatuagem em VIP e HD no feed."]) {
      expect(semTrava("site", t), t).toBe(true);
    }
  });
  it("homóglifo em palavra de preço: o texto é normalizado antes das listas", () => {
    reprova("Sem site, o pre\u200bço some", "preço");
  });
});

describe("achados anteriores que seguem valendo", () => {
  it("M1: visual.tom é livre (25/11), mas curto e com as travas: nada de contato, endereço ou preço", () => {
    const v = TATTOO.direcao.visual;
    for (const tom of ["liga 47 99999-8888", "https://x.example", "preço baixo", "", "ab", "x".repeat(31)]) expect(validarDirecaoSemSite({ ...TATTOO.direcao, visual: { ...v, tom } }, ctx(TATTOO)).ok, tom).toBe(false);
    for (const tom of [...LIMITES_SEM_SITE.tons, "noturno e cru", "Autoral", "editorial calmo"]) expect(validarDirecaoSemSite({ ...TATTOO.direcao, visual: { ...v, tom } }, ctx(TATTOO)).ok, tom).toBe(true);
  });
  it("M3: a rota exige a leitura do lead", () => {
    const gerado = pecasDoExemplo(TATTOO, false);
    for (const leitura of [undefined, null, {}, { bio: "x" }]) {
      const r = validarRetornoSemSite(gerado, pecasDoExemplo(TATTOO), { segmento: "servicos", leitura } as never);
      expect(r.ok, JSON.stringify(leitura)).toBe(false);
      if (!r.ok) expect(r.motivos.join()).toContain("leitura");
    }
  });
});

describe("lerDirecaoSemSite: o que a página aplica", () => {
  it("peça com direção válida devolve a direção; segmento e faixa saem da própria peça", () => {
    for (const e of EXEMPLOS_SEM_SITE) expect(lerDirecaoSemSite(pecasDoExemplo(e))?.visual.layout, e.chave).toBe(e.direcao.visual.layout);
  });

  it("sem direção, `{origem:'padrao'}`, direção adulterada ou rótulo fora da lista: null (a página sai como hoje)", () => {
    expect(lerDirecaoSemSite(pecasDoExemplo(TATTOO, false))).toBeNull();
    expect(lerDirecaoSemSite({ ...pecasDoExemplo(TATTOO, false), direcao: { origem: "padrao" } })).toBeNull(); // o padrão não existe mais
    expect(lerDirecaoSemSite({ ...pecasDoExemplo(TATTOO), direcao: { origem: "prancheta", ...com(TATTOO, { estiloBotao: "neon" }) } })).toBeNull();
    expect(lerDirecaoSemSite({ ...pecasDoExemplo(TATTOO), direcao: { origem: "prancheta", ...com(TATTOO, { apresentacao: "Estúdio de tatuagem autoral em Florianópolis, R$ 50." }) } })).toBeNull();
    expect(lerDirecaoSemSite({ ...pecasDoExemplo(TATTOO), direcao: { origem: "prancheta", ...com(TATTOO, { textos: undefined, rotulos: { tituloPresenca: "Como o perfil se apresenta hoje", botaoInstagram: "Ver no Instagram", botaoContato: "Agende sua consulta", botaoServicos: "Saiba mais" } }) } })).toBeNull(); // rótulo fora da lista neutra
    expect(lerDirecaoSemSite({ direcao: "texto" })).toBeNull();
    expect(lerDirecaoSemSite({})).toBeNull();
  });
});

describe("validarRetornoSemSite: o que volta do daemon", () => {
  const gerado = pecasDoExemplo(TATTOO, false);
  const retorno = (e = TATTOO) => pecasDoExemplo(e);

  it("conteúdo idêntico mais direção válida: grava o gerado pelo Hub com a direção", () => {
    const r = validarRetornoSemSite(gerado, retorno(), ctxRota(TATTOO));
    expect(r.ok).toBe(true);
    if (r.ok) expect((r.pecas.direcao as { origem: string }).origem).toBe("prancheta");
    if (r.ok) expect(canonico({ ...r.pecas, direcao: undefined })).toBe(canonico(gerado));
  });

  it("a ordem das chaves não importa (o jsonb do Postgres reordena)", () => {
    const embaralhado = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(retorno()).reverse())));
    expect(validarRetornoSemSite(gerado, embaralhado, ctxRota(TATTOO)).ok).toBe(true);
  });

  it("conteúdo observado adulterado reprova (nome, item, faixa, botão, link)", () => {
    const base = retorno();
    const mudar = (f: (p: ReturnType<typeof retorno>) => void) => { const p = JSON.parse(JSON.stringify(base)); f(p); return p; };
    for (const adulterado of [
      mudar((p) => { p.presenca.nome = "Outro Nome"; }),
      mudar((p) => { p.presenca.itens[0].tem = true; }),
            mudar((p) => { p.presenca.faixa = { id: "50mil_ou_mais", rotulo: "50 mil ou mais" }; }),
      mudar((p) => { p.links.botoes[1].href = "https://falso.example/"; }),
      mudar((p) => { p.links.botoes.pop(); }),
      mudar((p) => { (p as Record<string, unknown>).extra = "x"; }),
    ]) {
      const r = validarRetornoSemSite(gerado, adulterado, ctxRota(TATTOO));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.motivos.join()).toContain("conteúdo observado");
    }
  });

  it("direção inválida reprova o retorno, com os motivos; sem direção ou `padrao` também reprovam: não existe caminho sem direção", () => {
    const ruim = validarRetornoSemSite(gerado, { ...gerado, direcao: { origem: "prancheta", ...com(TATTOO, { apresentacao: "Estúdio com R$ 50 e site novo." }) } }, ctxRota(TATTOO));
    expect(ruim.ok).toBe(false);
    if (!ruim.ok) expect(ruim.motivos.join()).toContain("apresentação");
    for (const direcao of [{ origem: "padrao" }, undefined, { origem: "padrao", extra: 1 }, "x", null]) {
      const r = validarRetornoSemSite(gerado, { ...gerado, direcao }, ctxRota(TATTOO));
      expect(r.ok, JSON.stringify(direcao)).toBe(false);
    }
    expect(validarRetornoSemSite(gerado, null, ctxRota(TATTOO)).ok).toBe(false);
  });

  it("a rota confere o trecho na bio que VEM DO BANCO: apresentação fora da bio reprova o retorno", () => {
    const r = validarRetornoSemSite(gerado, { ...gerado, direcao: { origem: "prancheta", ...com(TATTOO, { apresentacao: "Estúdio de tatuagem com piercing e botox." }) } }, ctxRota(TATTOO));
    expect(r.ok).toBe(false);
  });
});

describe("o arquivo da rota é leve: só imports relativos, sem React, IA nem acervo", () => {
  const fonte = readFileSync(resolve(__dirname, "validar-direcao-sem-site.rota.ts"), "utf8");
  const imports = [...fonte.matchAll(/^\s*import\b[^;]*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
  it("todo import é relativo e nenhum aponta para IA, acervo ou React", () => {
    expect(imports.length).toBeGreaterThan(0);
    for (const i of imports) expect(i.startsWith("./"), i).toBe(true);
    expect(imports.join()).not.toMatch(/referencias|direcao-do-lead|direcao-sem-site(?![-\w])|revisao|react|daemon|servidor/);
  });
});
