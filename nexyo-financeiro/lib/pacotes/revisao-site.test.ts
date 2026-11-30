import { describe, expect, it, vi } from "vitest";
import { medirDesempenho, medirSeguranca, revisarComRefacao, revisarSite, revisarSiteEDemo, revisarSiteEDemoComRefacao, type LeadRevisao } from "./revisao-site";
import type { DirecaoDoNicho } from "./direcao";

const direcao = { ordem: ["servicos", "prova", "sobre", "contato"], servicos: "Serviços", sobre: "Sobre", tom: "pinho", plataforma: "agendamento" } as unknown as DirecaoDoNicho;
const lead: LeadRevisao = { nome: "Clínica Aurora", segmento: "clinica", telefone: "(11) 91234-5678", email: "contato@aurora.com.br" };

const LIMPO = `<!doctype html><html><head><meta name="robots" content="noindex">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter"><title>Aurora</title></head>
<body><h1>Clínica Aurora</h1><img src="/a.jpg" width="800" height="600"><img src="/b.jpg" loading="lazy" width="400" height="300">
<a href="tel:11912345678">Ligar (11) 91234-5678</a> contato@aurora.com.br <a>Agendar</a></body></html>`;

const iaOk = vi.fn(async () => JSON.stringify({ layout: { ok: true, motivo: "ok" }, estrategia: { ok: true, motivo: "ok" } }));

describe("lentes de código", () => {
  it("site limpo passa em segurança e desempenho", () => {
    expect(medirSeguranca(LIMPO, lead).ok).toBe(true);
    expect(medirDesempenho(LIMPO).ok).toBe(true);
  });
  it("telefone de terceiro reprova sem imprimir o número", () => {
    const r = medirSeguranca(LIMPO.replace("</body>", " (21) 98765-4321</body>"), lead);
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/telefone/);
    expect(r.motivo).not.toMatch(/98765/);
  });
  it("e-mail de terceiro reprova e o do próprio lead passa", () => {
    const r = medirSeguranca(LIMPO.replace("</body>", " outro@gmail.com</body>"), lead);
    expect(r.ok).toBe(false);
    expect(r.motivo).not.toMatch(/gmail/);
  });
  it("sem noindex, sem CSP ou com script de terceiro reprova", () => {
    expect(medirSeguranca(LIMPO.replace(/<meta name="robots"[^>]*>/, ""), lead).ok).toBe(false);
    expect(medirSeguranca(LIMPO.replace(/<meta http-equiv[^>]*>/, ""), lead).ok).toBe(false);
    const r = medirSeguranca(LIMPO.replace("</body>", '<script src="https://cdn.x.com/a.js"></script></body>'), lead);
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/script/);
  });
  it("site de 200 KB reprova em desempenho", () => {
    const r = medirDesempenho(LIMPO.replace("</body>", `<p>${"a".repeat(200 * 1024)}</p></body>`));
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/KB/);
  });
  it("img sem lazy ou sem dimensões reprova", () => {
    expect(medirDesempenho(LIMPO.replace(' loading="lazy"', "")).ok).toBe(false);
    expect(medirDesempenho(LIMPO.replace(' width="400" height="300"', "")).ok).toBe(false);
    expect(medirDesempenho(LIMPO.replace(' width="800" height="600"', "")).ok).toBe(false);
  });
  it("mais de uma folha de fonte bloqueante reprova", () => {
    const dois = LIMPO.replace("<title>", '<link rel="stylesheet" href="https://fonts.bunny.net/css?family=x"><title>');
    expect(medirDesempenho(dois).ok).toBe(false);
  });
});

describe("revisarSite", () => {
  it("aprova quando código e IA aprovam", async () => {
    const r = await revisarSite(LIMPO, direcao, lead, { ia: iaOk });
    expect(r.aprovado).toBe(true);
    expect(Object.keys(r.lentes).sort()).toEqual(["desempenho", "estrategia", "layout", "seguranca"]);
  });
  it("o prompt não leva o HTML inteiro nem PII", async () => {
    const ia = vi.fn(async (_p: string) => iaOk());
    await revisarSite(LIMPO, direcao, lead, { ia });
    const p = ia.mock.calls[0][0];
    expect(p).toMatch(/clinica/);
    expect(p).not.toMatch(/91234/);
    expect(p).not.toMatch(/<img/);
  });
  it("IA indisponível ou JSON inválido nunca aprova", async () => {
    for (const ia of [async () => { throw new Error("fora"); }, async () => "não é json", async () => "{}"]) {
      const r = await revisarSite(LIMPO, direcao, lead, { ia });
      expect(r.aprovado).toBe(false);
      expect(r.lentes.layout).toEqual({ ok: false, motivo: "revisora indisponível" });
      expect(r.lentes.estrategia.ok).toBe(false);
      expect(r.lentes.seguranca.ok).toBe(true);
    }
  });
  it("sem deps.ia as lentes de layout e estratégia reprovam com 'revisora não injetada'", async () => {
    const r = await revisarSite(LIMPO, direcao, lead);
    expect(r.aprovado).toBe(false);
    expect(r.lentes.layout).toEqual({ ok: false, motivo: "revisora não injetada" });
    expect(r.lentes.estrategia).toEqual({ ok: false, motivo: "revisora não injetada" });
    expect(r.lentes.seguranca.ok).toBe(true);
  });
  it("a IA não decide segurança: reprovação de código vale mesmo com IA aprovando", async () => {
    const r = await revisarSite(LIMPO.replace(/<meta name="robots"[^>]*>/, ""), direcao, lead, { ia: iaOk });
    expect(r.aprovado).toBe(false);
    expect(r.lentes.seguranca.ok).toBe(false);
  });
});

describe("revisarComRefacao", () => {
  const ruim = LIMPO.replace(/<meta name="robots"[^>]*>/, "");
  it("aprovado de primeira não refaz", async () => {
    const gerar = vi.fn(async () => LIMPO);
    const r = await revisarComRefacao(gerar, direcao, lead, { ia: iaOk, html: LIMPO });
    expect(r.estado).toBe("aprovado");
    expect(gerar).not.toHaveBeenCalled();
  });
  it("refaz uma vez com os motivos e aprova", async () => {
    const gerar = vi.fn(async (_m: string[]) => LIMPO);
    const r = await revisarComRefacao(gerar, direcao, lead, { ia: iaOk, html: ruim });
    expect(gerar).toHaveBeenCalledTimes(1);
    expect(gerar.mock.calls[0][0].join(" ")).toMatch(/noindex/);
    expect(r.estado).toBe("aprovado");
  });
  it("sem deps.ia vai direto para revisar_humano, sem refazer", async () => {
    const gerar = vi.fn(async () => LIMPO);
    const r = await revisarComRefacao(gerar, direcao, lead, { html: LIMPO });
    expect(gerar).not.toHaveBeenCalled();
    expect(r.estado).toBe("revisar_humano");
    if (r.estado === "revisar_humano") expect(r.lentes.layout.motivo).toBe("revisora não injetada");
  });
  it("reprovando de novo vira revisar_humano, com uma só refação", async () => {
    const gerar = vi.fn(async () => ruim);
    const r = await revisarComRefacao(gerar, direcao, lead, { ia: iaOk, html: ruim });
    expect(gerar).toHaveBeenCalledTimes(1);
    expect(r.estado).toBe("revisar_humano");
    if (r.estado === "revisar_humano") expect(r.lentes.seguranca.ok).toBe(false);
  });
});

describe("revisão — brechas da revisão Codex", () => {
  const com = (trecho: string) => LIMPO.replace("</body>", `${trecho}</body>`);
  const seg = (trecho: string, host?: string) => medirSeguranca(com(trecho), lead, host);

  it("PII: entidades HTML decodificadas antes de procurar", () => {
    expect(seg("<p>outro&#64;example.test</p>").ok).toBe(false);
    expect(seg("<p>outro&#x40;example.test</p>").ok).toBe(false);
    expect(seg("<p>outro&commat;example.test</p>").ok).toBe(false);
    expect(seg("<p>(21)&nbsp;98765-4321</p>").ok).toBe(false);
  });
  it("PII: atributos alt, title, aria-label, content, href e data-*", () => {
    expect(seg('<img alt="fale com outro@example.test" src="/c.jpg" loading="lazy" width="1" height="1">').ok).toBe(false);
    expect(seg('<span title="(21) 98765-4321">x</span>').ok).toBe(false);
    expect(seg('<button aria-label="ligue 21987654321">x</button>').ok).toBe(false);
    expect(seg('<meta name="description" content="outro@example.test">').ok).toBe(false);
    expect(seg('<a href="mailto:outro@example.test">x</a>').ok).toBe(false);
    expect(seg('<a href="tel:+5521987654321">x</a>').ok).toBe(false);
    expect(seg('<div data-contato="2198765-4321">x</div>').ok).toBe(false);
  });
  it("PII: o contato do lead passa em qualquer lugar, inclusive em atributo e entidade", () => {
    expect(seg('<a href="mailto:contato@aurora.com.br">x</a><span title="(11) 91234-5678">y</span><p>contato&#64;aurora.com.br</p>').ok).toBe(true);
    expect(seg('<a href="tel:+5511912345678">x</a>').ok).toBe(true);
  });
  it("PII: telefone com e sem DDD, 8 ou 9 dígitos, com ou sem separador", () => {
    for (const t of ["21 98765-4321", "2198765-4321", "(21) 3456-7890", "2134567890", "98765-4321", "3456-7890", "98765 4321", "34567890", "987654321".padEnd(9, "1") + "0"]) {
      expect(seg(`<p>${t}</p>`).ok, t).toBe(false);
    }
  });
  it("PII: ano, CEP e preço não são telefone", () => {
    for (const t of ["2024 2025", "2024-2025", "desde 2019", "CEP 01310-100", "CEP 01310100 ", "R$ 1.234,56", "R$ 12.345.678", "CNPJ 12.345.678/0001-90", "20 anos", "800x600"]) {
      expect(seg(`<p>${t}</p>`).ok, t).toBe(true);
    }
  });
  it("noindex e CSP dentro de comentário não valem; CSP vazia reprova", () => {
    const sem = LIMPO.replace(/<meta name="robots"[^>]*>/, "<!-- <meta name=\"robots\" content=\"noindex\"> -->");
    expect(medirSeguranca(sem, lead).ok).toBe(false);
    const semCsp = LIMPO.replace(/<meta http-equiv[^>]*>/, "<!-- <meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'self'\"> -->");
    expect(medirSeguranca(semCsp, lead).ok).toBe(false);
    expect(medirSeguranca(LIMPO.replace(`content="default-src 'self'"`, 'content=""'), lead).ok).toBe(false);
  });
  it("scripts: src com entidade, host próprio e relativo, iframe/embed/object", () => {
    expect(seg('<script src="https&#58;//cdn.x.com/a.js"></script>').ok).toBe(false);
    expect(seg('<script src="//cdn.x.com/a.js"></script>').ok).toBe(false);
    expect(seg('<script src="/a.js"></script><script src="a.js"></script>').ok).toBe(true);
    expect(seg('<script src="https://nexyo.mateusfb.com/a.js"></script>').ok).toBe(true);
    expect(seg('<script src="https://outro.com/a.js"></script>', "outro.com").ok).toBe(true);
    expect(seg('<script src="https://nexyo.mateusfb.com/a.js"></script>', "outro.com").ok).toBe(false);
    expect(seg('<iframe src="https://youtube.com/embed/x"></iframe>').ok).toBe(false);
    expect(seg('<embed src="https://x.com/a.swf">').ok).toBe(false);
    expect(seg('<object data="https://x.com/a.swf"></object>').ok).toBe(false);
    expect(seg('<iframe src="/mapa.html"></iframe>').ok).toBe(true);
  });
  it("imagens: width e height inteiros positivos; auto e zero reprovam", () => {
    expect(medirDesempenho(LIMPO.replace('width="800" height="600"', 'width="auto" height="auto"')).ok).toBe(false);
    expect(medirDesempenho(LIMPO.replace('width="800" height="600"', 'width="0" height="600"')).ok).toBe(false);
    expect(medirDesempenho(LIMPO.replace('width="800" height="600"', 'width="80.5" height="600"')).ok).toBe(false);
  });
  it("fontes: onload não livra, media=print livra, @import conta, @font-face exige font-display", () => {
    const link2 = (extra: string) => LIMPO.replace("<title>", `<link rel="stylesheet" href="https://fonts.bunny.net/css?family=x"${extra}><title>`);
    expect(medirDesempenho(link2(` onload="this.media='all'"`)).ok).toBe(false);
    expect(medirDesempenho(link2(' media="print"')).ok).toBe(true);
    const imp = LIMPO.replace("<title>", `<style>@import url("https://fonts.bunny.net/css?family=x");</style><title>`);
    expect(medirDesempenho(imp).ok).toBe(false);
    const face = (css: string) => LIMPO.replace("<title>", `<style>${css}</style><title>`);
    expect(medirDesempenho(face("@font-face{font-family:A;src:url(/a.woff2)}")).ok).toBe(false);
    expect(medirDesempenho(face("@font-face{font-family:A;src:url(/a.woff2);font-display:swap}")).ok).toBe(true);
  });
  it("prompt: id e class anonimizados, texto com PII mascarado e CSS mascarado de até 3 KB", async () => {
    const ia = vi.fn(async (_p: string) => iaOk());
    const html = LIMPO.replace("<body>", `<body><section id="contato-outro&#64;example.test" class="c-21987654321"><h2>Fale: outro&#64;example.test</h2></section><style>body{display:none;color:#fff;background:#000} .x::after{content:"outro@example.test"}${"/*".padEnd(5, " ")}*/ .big{margin:0}${".y{top:0}".repeat(600)}</style>`);
    await revisarSite(html, direcao, lead, { ia });
    const p = ia.mock.calls[0][0];
    expect(p).not.toMatch(/example\.test|outro|21987654321|987654321/);
    expect(p).toMatch(/display:none/);
    const css = /CSS:([\s\S]*?)(?:\nResponda|$)/.exec(p)?.[1] ?? "";
    expect(css.length).toBeLessThanOrEqual(3072 + 16);
  });
  it("prompt: as cores da direção do lead (style inline) entram no extrato mesmo com o CSS comum passando de 3 KB", async () => {
    const ia = vi.fn(async (_p: string) => iaOk());
    const html = LIMPO.replace("<body>", `<body><style>${".y{color:var(--abismo)}".repeat(400)}</style><div class="pk pk-site" style="--pk-v-fundo:#f4efe6;--pk-v-texto:#1f1b16;--pk-v-acento:#b5532a;--pk-v-apoio:#d9c9b0">`).replace("</body>", "</div></body>");
    await revisarSite(html, direcao, lead, { ia });
    const css = /CSS:([\s\S]*?)(?:\nResponda|$)/.exec(ia.mock.calls[0][0])?.[1] ?? "";
    expect(css).toContain("--pk-v-acento:#b5532a");
    expect(css).toContain("--pk-v-fundo:#f4efe6");
    expect(css.length).toBeLessThanOrEqual(3072 + 16);
  });
  it("prompt: body{display:none} muda o prompt", async () => {
    const ia = vi.fn(async (_p: string) => iaOk());
    await revisarSite(LIMPO, direcao, lead, { ia });
    await revisarSite(LIMPO.replace("</head>", "<style>body{display:none}</style></head>"), direcao, lead, { ia });
    expect(ia.mock.calls[0][0]).not.toBe(ia.mock.calls[1][0]);
  });
});

describe("revisão — re-revisão Codex", () => {
  const com = (trecho: string) => LIMPO.replace("</body>", `${trecho}</body>`);
  const seg = (trecho: string, host?: string) => medirSeguranca(com(trecho), lead, host);
  const resumo = async (html: string) => {
    const ia = vi.fn(async (_p: string) => iaOk());
    await revisarSite(html, direcao, lead, { ia });
    return ia.mock.calls[0][0];
  };

  it("PII: wa.me, api.whatsapp.com e tel: de terceiro reprovam; o do lead passa", () => {
    expect(seg('<a href="https://wa.me/5521987654321">x</a>').ok).toBe(false);
    expect(seg('<a href="https://wa.me/5521987654321?text=oi">x</a>').ok).toBe(false);
    expect(seg('<a href="https://api.whatsapp.com/send?phone=5521987654321&text=oi">x</a>').ok).toBe(false);
    expect(seg('<a href="tel:+5521987654321">x</a>').ok).toBe(false);
    expect(seg('<a href="https://wa.me/5511912345678">x</a>').ok).toBe(true);
    expect(seg('<a href="https://api.whatsapp.com/send?phone=5511912345678">x</a>').ok).toBe(true);
  });
  it("telefone: compara DDD + número inteiro, não os 8 últimos dígitos", () => {
    expect(seg("<p>(21) 91234-5678</p>").ok).toBe(false);
    expect(seg("<p>+55 21 91234-5678</p>").ok).toBe(false);
    expect(seg("<p>(11) 91234-5678</p>").ok).toBe(true);
    expect(seg("<p>+55 (11) 91234-5678</p>").ok).toBe(true);
  });
  it("telefone sem DDD só passa se bater com o cadastro sem o DDD", () => {
    expect(seg("<p>91234-5678</p>").ok).toBe(true);
    expect(seg("<p>98765-4321</p>").ok).toBe(false);
  });
  it("URL com tab, quebra de linha e espaço é limpa antes do host", () => {
    expect(seg('<script src="https:\t//cdn.x.com/a.js"></script>').ok).toBe(false);
    expect(seg('<script src="ht\ntps://cdn.x.com/a.js"></script>').ok).toBe(false);
    expect(seg('<script src=" //cdn.x.com/a.js"></script>').ok).toBe(false);
    expect(seg('<script src="https://nexyo.mateusfb.com/a.js"></script>').ok).toBe(true);
  });
  it("todo iframe com srcdoc reprova", () => {
    expect(seg(`<iframe srcdoc="<script src='https://cdn.x.com/a.js'></script>"></iframe>`).ok).toBe(false);
    expect(seg('<iframe srcdoc="<p>oi</p>"></iframe>').ok).toBe(false);
  });
  it("resumo: esconder CTA, parágrafo ou título muda o resumo", async () => {
    const base = LIMPO.replace("<a>Agendar</a>", '<a class="cta">Agendar</a><p>Texto</p>');
    const normal = await resumo(base);
    expect(await resumo(base.replace('class="cta"', 'class="cta" hidden'))).not.toBe(normal);
    expect(await resumo(base.replace('class="cta"', 'class="cta" style="display:none"'))).not.toBe(normal);
    expect(await resumo(base.replace('class="cta"', 'class="cta" style="opacity:0"'))).not.toBe(normal);
    expect(await resumo(base.replace("<p>", '<p style="visibility:hidden">'))).not.toBe(normal);
    expect(await resumo(base.replace("<h1>", "<h1 hidden>"))).not.toBe(normal);
    const porCss = await resumo(base.replace("</head>", "<style>.cta{display:none}</style></head>"));
    expect(porCss).toMatch(/oculto/);
    expect(await resumo(base.replace("</head>", "<style>#x{display:none}</style></head>").replace("<p>", '<p id="x">'))).toMatch(/oculto/);
  });
  it("resumo: regra de visibilidade depois de 2 KB entra; regra irrelevante fica de fora", async () => {
    const lixo = ".a{margin:0;padding:1px}".repeat(200);
    const p = await resumo(LIMPO.replace("</head>", `<style>${lixo}.cta{display:none}</style></head>`));
    expect(p).toMatch(/\.cta\{display:none\}/);
    expect(p).not.toMatch(/padding/);
  });
  it("fontes: duas folhas CSS comuns não reprovam; duas de fonte reprovam", () => {
    const comuns = LIMPO.replace("<title>", '<link rel="stylesheet" href="/a.css"><link rel="stylesheet" href="/b.css"><title>');
    expect(medirDesempenho(comuns).ok).toBe(true);
    const typekit = LIMPO.replace("<title>", '<link rel="stylesheet" href="https://use.typekit.net/abc.css"><title>');
    expect(medirDesempenho(typekit).ok).toBe(false);
    const dataUri = LIMPO.replace("<title>", '<link rel="stylesheet" href="data:text/css,@font-face{font-family:A}"><title>');
    expect(medirDesempenho(dataUri).ok).toBe(false);
  });
});

describe("revisão — terceira rodada Codex", () => {
  const resumo = async (html: string) => {
    const ia = vi.fn(async (_p: string) => iaOk());
    await revisarSite(html, direcao, lead, { ia });
    return ia.mock.calls[0][0] as string;
  };
  const base = LIMPO.replace("<a>Agendar</a>", '<a class="cta">Agendar</a>');
  const linhaCta = (p: string) => /CTA: .*/.exec(p)?.[0] ?? "";

  it("oculto por ancestral: section hidden com CTA muda o resumo", async () => {
    const visivel = await resumo(base.replace("</body>", "<section><h2>Planos</h2><p>Texto</p><a class=\"cta\">Comprar</a></section></body>"));
    const oculto = await resumo(base.replace("</body>", "<section hidden><h2>Planos</h2><p>Texto</p><a class=\"cta\">Comprar</a></section></body>"));
    expect(oculto).not.toBe(visivel);
    expect(linhaCta(oculto)).toMatch(/\[oculto\] Comprar/);
    expect(oculto).toMatch(/\[oculto\] Planos/);
    expect(oculto).toMatch(/\[oculto\] Texto/);
  });
  it("oculto por ancestral: style inline e classe do CSS no pai; irmão e fechado não herdam", async () => {
    const porStyle = await resumo(base.replace("</body>", '<div style="display:none"><a class="cta">Comprar</a></div></body>'));
    expect(linhaCta(porStyle)).toMatch(/\[oculto\] Comprar/);
    const porCss = await resumo(base.replace("</head>", "<style>.fechado{opacity:0}</style></head>").replace("</body>", '<div class="fechado"><a class="cta">Comprar</a></div></body>'));
    expect(linhaCta(porCss)).toMatch(/\[oculto\] Comprar/);
    const depois = await resumo(base.replace("</body>", '<div hidden><p>x</p></div><a class="cta">Comprar</a></body>'));
    expect(linhaCta(depois)).not.toMatch(/\[oculto\] Comprar/);
  });
  it("seletor composto não marca, mas segue no extrato de CSS", async () => {
    const html = base.replace("</head>", "<style>.menu-fechado .cta{display:none}</style></head>");
    const p = await resumo(html);
    expect(linhaCta(p)).not.toMatch(/oculto/);
    expect(p).toMatch(/\.menu-fechado \.cta\{display:none\}/);
    const dentro = await resumo(html.replace("</body>", '<div class="menu-fechado"><a class="cta">Comprar</a></div></body>'));
    expect(linhaCta(dentro)).not.toMatch(/\[oculto\] Comprar/);
  });
  it("seletor simples tag.classe marca", async () => {
    const p = await resumo(base.replace("</head>", "<style>a.cta{display:none}</style></head>"));
    expect(linhaCta(p)).toMatch(/\[oculto\] Agendar/);
  });
  it("cadastro sem DDD: o próprio telefone passa, outro reprova", () => {
    const semDdd: LeadRevisao = { ...lead, telefone: "91234-5678" };
    const com = (t: string) => medirSeguranca(LIMPO.replace(/<a href="tel[^]*?<\/a>/, "").replace("</body>", `${t}</body>`), semDdd);
    expect(com("<p>91234-5678</p>").ok).toBe(true);
    expect(com("<p>(11) 91234-5678</p>").ok).toBe(true);
    expect(com("<p>98765-4321</p>").ok).toBe(false);
  });
});

describe("site e demonstração numa revisão só (a demo passa pela Prancheta, 24/11)", () => {
  const DEMO = LIMPO.replace("<h1>Clínica Aurora</h1>", "<h1>Perguntas repetidas nos comentários</h1>");
  const lentesOk = { layout: { ok: true, motivo: "ok" }, estrategia: { ok: true, motivo: "ok" } };

  it("UMA chamada de IA julga as duas páginas; as lentes de código medem cada uma", async () => {
    const ia = vi.fn(async (_p: string) => JSON.stringify({ ...lentesOk, demo: lentesOk }));
    const r = await revisarSiteEDemo({ site: LIMPO, demo: DEMO }, direcao, lead, { ia });
    expect(ia).toHaveBeenCalledTimes(1);
    const prompt = ia.mock.calls[0][0];
    expect(prompt).toMatch(/Clínica Aurora/);
    expect(prompt).toMatch(/Demonstração[\s\S]*Perguntas repetidas/);
    expect(r).toMatchObject({ aprovado: true, demo: { seguranca: { ok: true }, desempenho: { ok: true }, layout: { ok: true } } });
  });

  it("demo reprovada (ou sem resposta para ela) reprova o par; demo com telefone de terceiro reprova por código", async () => {
    const semDemo = vi.fn(async () => JSON.stringify(lentesOk));
    expect((await revisarSiteEDemo({ site: LIMPO, demo: DEMO }, direcao, lead, { ia: semDemo })).aprovado).toBe(false);
    const ok = vi.fn(async () => JSON.stringify({ ...lentesOk, demo: lentesOk }));
    const r = await revisarSiteEDemo({ site: LIMPO, demo: DEMO.replace("</body>", " (21) 98765-4321</body>") }, direcao, lead, { ia: ok });
    expect(r.aprovado).toBe(false);
    expect(r.demo!.seguranca.motivo).toMatch(/telefone/);
  });

  it("sem demo, é a revisão do site (mesmo prompt, sem bloco da demonstração)", async () => {
    const ia = vi.fn(async (_p: string) => JSON.stringify(lentesOk));
    const r = await revisarSiteEDemo({ site: LIMPO, demo: null }, direcao, lead, { ia });
    expect(r).toMatchObject({ aprovado: true, demo: null });
    expect(ia.mock.calls[0][0]).not.toMatch(/Demonstração/);
  });

  it("refaz UMA vez com os motivos das duas páginas (os da demo marcados); no máximo 2 chamadas de revisão", async () => {
    let n = 0;
    const ia = vi.fn(async () => JSON.stringify({ ...lentesOk, demo: n++ === 0 ? { ...lentesOk, layout: { ok: false, motivo: "botão some" } } : lentesOk }));
    const motivos: string[][] = [];
    const r = await revisarSiteEDemoComRefacao(async (m) => { motivos.push(m); return { site: LIMPO, demo: DEMO }; }, direcao, lead, { ia });
    expect(r.estado).toBe("aprovado");
    expect(motivos).toEqual([[], ["demo layout: botão some"]]);
    expect(ia).toHaveBeenCalledTimes(2);
  });
});

describe("o que a revisora recebe: o aplicado pela direção", () => {
  const APLICADO = `<!doctype html><html><head><meta name="robots" content="noindex"><meta http-equiv="Content-Security-Policy" content="default-src 'self'"></head><body>
<div class="pk pk-site" data-visual="hero-imagem" data-heroi="painel">
<header class="pk-site-cab"><a class="pk-site-cta pk-site-cta--cab" href="#contato">Conversar sobre um filme</a></header>
<main><section id="inicio" class="pk-site-hero" data-secao="hero"><h1>FLUXA Filmes</h1><p class="pk-site-hero-chamada">Filmes publicitários em São Paulo</p><p class="pk-site-hero-sub">Produtora desde 2012.</p><a class="pk-site-cta" href="#contato">Conversar sobre um filme</a></section>
<section id="sobre" class="pk-site-secao" data-secao="sobre"><h2>A produtora</h2><p>Texto do lead.</p></section>
<section id="servicos" class="pk-site-secao" data-secao="servicos"><h2>O que fazemos</h2></section>
<section id="contato" data-secao="contato"><h2>Conversar sobre um filme</h2></section></main></div></body></html>`;

  it("o resumo diz o layout aplicado e o efeito dele no CSS, a ordem das seções, o título, o subtítulo e os CTAs", async () => {
    const { resumirHtml } = await import("./revisao-site");
    const r = resumirHtml(APLICADO);
    expect(r).toMatch(/Layout aplicado: hero-imagem \(data-visual\): [^\n]*primeira dobra/);
    expect(r).toMatch(/Seções na ordem: hero, sobre «A produtora», servicos «O que fazemos», contato/);
    expect(r).toMatch(/Título: FLUXA Filmes · Filmes publicitários em São Paulo/);
    expect(r).toMatch(/Subtítulo: Produtora desde 2012\./);
    expect(r).toMatch(/CTA: Conversar sobre um filme/);
  });

  it("sem direção visual, o resumo diz que vale o visual do nicho e o herói dele", async () => {
    const { resumirHtml } = await import("./revisao-site");
    expect(resumirHtml(APLICADO.replace(' data-visual="hero-imagem"', ""))).toMatch(/Layout aplicado: nenhum \(visual do nicho\); herói painel: [^\n]*bloco/);
  });

  it("o prompt julga o que a direção controla e o texto escrito pela IA, sem reprovar por fato (já conferido pelas travas)", async () => {
    const { montarPrompt } = await import("./revisao-site");
    const p = montarPrompt(APLICADO, direcao, lead, { seguranca: { ok: true, motivo: "" }, desempenho: { ok: true, motivo: "" } });
    expect(p).toMatch(/ordem e a escolha das seções, o título, o subtítulo e os CTAs/);
    expect(p).toMatch(/texto foi escrito pela IA[^\n]*travas[^\n]*não reprove por fato/);
    // a ordem do nicho e o herói do nicho não entram: o que vale é o aplicado no resumo
    expect(p).not.toMatch(/Direção: ordem/);
    expect(p).not.toMatch(/hero padrão|hero painel/);
  });
});
