import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { describe, expect, it, vi } from "vitest";
import { EXEMPLOS_SEM_SITE, faixaDoExemplo, pecasDoExemplo } from "@/lib/pacotes/exemplos-sem-site";
import { bioLimpa } from "@/lib/pacotes/validar-direcao-sem-site.rota";
import { filaSemSite } from "./fila-sem-site";
import { atenderSemSite, type FilaSemSite, type LinhaSemSite } from "./rota-sem-site";

const [TATTOO, CONFEITARIA] = EXEMPLOS_SEM_SITE;
const ID = "11111111-1111-4111-8111-111111111111";
const gerado = pecasDoExemplo(TATTOO, false);
const linha: LinhaSemSite = { pacote_id: "p", lead_nome: TATTOO.lead.nome, segmento: TATTOO.lead.segmento, bio: TATTOO.lead.bio, faixa: faixaDoExemplo(TATTOO), demo: gerado as never, tentativa: 1 };

function fila(l: LinhaSemSite | null = linha, salvou = "ok") {
  const f: FilaSemSite = { semSiteLer: vi.fn(async () => l), semSiteSalvar: vi.fn(async () => salvou), semSiteTentar: vi.fn(async () => ({ resultado: "ok", gastas: 1 })) };
  return f;
}
const salvar = (f: FilaSemSite, b: Record<string, unknown>) => atenderSemSite(f, ID, { acao: "salvar", ...b });
const comDirecao = (o: Record<string, unknown> = {}) => ({ ...gerado, direcao: { origem: "prancheta", ...TATTOO.direcao, ...o } });

describe("deadlock do banco vira 503 (o daemon repete a gravação, que é idempotente)", () => {
  it("40P01 e `deadlock detected` no salvar: 503 tentar_de_novo; outro erro do banco segue lançando", async () => {
    for (const msg of ["deadlock detected", "error 40P01"]) {
      const f = fila(); (f.semSiteSalvar as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error(msg));
      const r = await salvar(f, { estado: "refazer", motivo: "m", tentativas: 1 });
      expect(r).toMatchObject({ status: 503, corpo: { codigo: "tentar_de_novo" } });
    }
    const f = fila(); (f.semSiteSalvar as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("conexão caiu"));
    await expect(salvar(f, { estado: "refazer", motivo: "m", tentativas: 1 })).rejects.toThrow("conexão caiu");
    const g = fila(); (g.semSiteSalvar as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("deadlock detected"));
    expect(await salvar(g, { estado: "aprovado", pecas: comDirecao(), tentativas: 1 })).toMatchObject({ status: 503 });
  });
});

describe("tentar: o contador de tentativas de IA mora no banco", () => {
  it("200 com o total gasto; teto vira 409 `teto`; pedido inválido 409; o banco não é tocado por `sondar`", async () => {
    const f = fila();
    expect(await atenderSemSite(f, ID, { acao: "tentar" })).toEqual({ status: 200, corpo: { ok: true, gastas: 1 } });
    (f.semSiteTentar as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ resultado: "teto", gastas: 3 });
    expect(await atenderSemSite(f, ID, { acao: "tentar" })).toMatchObject({ status: 409, corpo: { codigo: "teto" } });
    (f.semSiteTentar as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ resultado: "pedido_invalido", gastas: 0 });
    expect(await atenderSemSite(f, ID, { acao: "tentar" })).toMatchObject({ status: 409 });
  });
});

describe("sondar: o daemon confere que a rota existe antes de assumir o pedido", () => {
  it("responde 200 sem tocar no banco", async () => {
    const f = fila();
    expect(await atenderSemSite(f, ID, { acao: "sondar" })).toEqual({ status: 200, corpo: { ok: true } });
    expect(f.semSiteLer).not.toHaveBeenCalled();
    expect(f.semSiteSalvar).not.toHaveBeenCalled();
  });
});

describe("a bio limpa também na rota (defesa em profundidade)", () => {
  it("ler devolve a bio sem telefone, e-mail nem URL, mesmo que o banco a devolva crua", async () => {
    const crua = { ...linha, bio: "Fotos. WhatsApp: 48 99999 / 0000, ４８ ９９９９９, oi@estudio.example, https://estudio.example/x" };
    const r = await atenderSemSite(fila(crua), ID, { acao: "ler" });
    const bio = (r.corpo.entrada as { bio: string }).bio;
    expect(bio).not.toMatch(/\p{Nd}|@|https?:|\.example/u);
    expect(bio).toContain("¦");
  });
});

describe("ler", () => {
  it("entrega as peças, nome, segmento, bio, faixa e tentativa; nada de telefone nem e-mail", async () => {
    const r = await atenderSemSite(fila(), ID, { acao: "ler" });
    expect(r.status).toBe(200);
    expect(r.corpo.entrada).toEqual({ pecas: gerado, nome: TATTOO.lead.nome, segmento: "servicos", bio: bioLimpa(TATTOO.lead.bio), faixa: faixaDoExemplo(TATTOO), tentativa: 1, perfil: null, perfilStatus: "sem_suporte", historico: [] });
    expect(Object.keys(r.corpo.entrada as object).sort()).toEqual(["bio", "faixa", "historico", "nome", "pecas", "perfil", "perfilStatus", "segmento", "tentativa"]);
    expect(JSON.stringify(r.corpo)).not.toMatch(/telefone|"email":|mailto:|tel:/i);
  });
  it("pedido que não aguarda: 409 com o código que encerra o pedido", async () => {
    const r = await atenderSemSite(fila(null), ID, { acao: "ler" });
    expect(r.status).toBe(409);
    expect(r.corpo.codigo).toBe("nao_aguarda");
  });
  it("acao desconhecida: 400", async () => {
    expect((await atenderSemSite(fila(), ID, { acao: "apagar" })).status).toBe(400);
  });
});

describe("salvar aprovado: a rota confere tudo e grava o que o HUB gerou mais a direção", () => {
  it("direção válida: 200, e o que vai ao banco são as peças do Hub com a direção validada", async () => {
    const f = fila();
    const r = await salvar(f, { estado: "aprovado", pecas: comDirecao(), motivo: "aprovado nas 6 lentes", tentativas: 1 });
    expect(r).toEqual({ status: 200, corpo: { ok: true } });
    const [id, estado, pecas, motivo, n] = (f.semSiteSalvar as ReturnType<typeof vi.fn>).mock.calls[0];
    expect([id, estado, motivo, n]).toEqual([ID, "aprovado", "aprovado nas 6 lentes", 1]);
    expect(pecas.direcao).toMatchObject({ origem: "prancheta", apresentacao: TATTOO.direcao.apresentacao });
    expect({ ...pecas, direcao: undefined }).toEqual({ ...gerado, direcao: undefined });
  });

  it("peças adulteradas (nome, item, botão, chave extra): 400 e nada gravado", async () => {
    const mudar = (g: (p: Record<string, any>) => void) => { const p = JSON.parse(JSON.stringify(comDirecao())); g(p); return p; };
    for (const adulterada of [
      mudar((p) => { p.presenca.nome = "Outro"; }),
      mudar((p) => { p.presenca.itens[0].tem = true; }),
      mudar((p) => { p.links.botoes[1].href = "https://falso.example/"; }),
      mudar((p) => { p.extra = "x"; }),
      mudar((p) => { p.links.nome = "Estúdio Falso"; }),
    ]) {
      const f = fila();
      const r = await salvar(f, { estado: "aprovado", pecas: adulterada, tentativas: 1 });
      expect(r.status).toBe(400);
      expect(JSON.stringify(r.corpo)).toContain("conteúdo observado");
      expect(f.semSiteSalvar).not.toHaveBeenCalled();
    }
  });

  it("direção que viola trava, lista fechada ou fidelidade: 400 com os motivos", async () => {
    for (const [mudanca, parte] of [
      [{ apresentacao: "Estúdio de tatuagem há dez anos." }, "não é uma das frases citáveis"],
      [{ apresentacao: "Gаrаntiа de rеsultаdо em tatuagem." }, "alfabeto"],
      [{ apresentacao: "Estúdio de tatuagem com piercing e botox." }, "não é uma das frases citáveis"],
      [{ visual: { ...TATTOO.direcao.visual, tom: "liga 47 99999-8888" } }, "tom"],
      [{ textos: { ...TATTOO.direcao.textos, subtitulo: "Atendimento garantido e com desconto pelo perfil." } }, "textos.subtitulo"],
      [{ textos: undefined }, "textos ausente"],
      [{ estiloBotao: "neon" }, "estiloBotao"],
    ] as const) {
      const f = fila();
      const r = await salvar(f, { estado: "aprovado", pecas: comDirecao(mudanca), tentativas: 1 });
      expect(r.status, JSON.stringify(mudanca)).toBe(400);
      expect(JSON.stringify(r.corpo), JSON.stringify(mudanca)).toContain(parte);
      expect(f.semSiteSalvar).not.toHaveBeenCalled();
    }
  });

  it("sem direção, `padrao` ou direção só com origem: 400 (o caminho sem direção não existe)", async () => {
    for (const pecas of [gerado, { ...gerado, direcao: { origem: "padrao" } }, { ...gerado, direcao: "x" }]) {
      const f = fila();
      expect((await salvar(f, { estado: "aprovado", pecas, tentativas: 1 })).status).toBe(400);
      expect(f.semSiteSalvar).not.toHaveBeenCalled();
    }
  });

  it("a fidelidade vale na rota: a bio vem do banco (não do daemon); sem bio, só nome e segmento valem", async () => {
    const semBio = fila({ ...linha, bio: null });
    const r = await salvar(semBio, { estado: "aprovado", pecas: comDirecao(), tentativas: 1 });
    expect(r.status).toBe(400); // sem bio, nenhum trecho pode ser literal
    expect(JSON.stringify(r.corpo)).toContain("não é uma das frases citáveis");
  });

  it("telefone no motivo ou nas peças: 400; peças ausentes: 400; o pedido que sumiu: 409", async () => {
    const f = fila();
    expect((await salvar(f, { estado: "aprovado", pecas: comDirecao(), motivo: "fale (48) 99999-0000", tentativas: 1 })).status).toBe(400);
    expect((await salvar(f, { estado: "aprovado", tentativas: 1 })).status).toBe(400);
    expect((await salvar(fila(null), { estado: "aprovado", pecas: comDirecao(), tentativas: 1 })).status).toBe(409);
    expect(f.semSiteSalvar).not.toHaveBeenCalled();
  });

  it("estado e tentativas inválidos: 400", async () => {
    const f = fila();
    for (const b of [{ estado: "quase", tentativas: 1 }, { estado: "aprovado", pecas: comDirecao() }, { estado: "aprovado", pecas: comDirecao(), tentativas: 0 }, { estado: "aprovado", pecas: comDirecao(), tentativas: 4 }, { estado: "aprovado", pecas: comDirecao(), tentativas: 1.5 }, { estado: "aprovado", pecas: comDirecao(), tentativas: "1" }]) {
      expect((await salvar(f, b)).status, JSON.stringify(b).slice(0, 60)).toBe(400);
    }
    expect(f.semSiteSalvar).not.toHaveBeenCalled();
  });
});

describe("salvar refazer: só o motivo, nunca visual", () => {
  it("grava com pecas null mesmo que o daemon mande peças com direção", async () => {
    const f = fila();
    const r = await salvar(f, { estado: "refazer", pecas: comDirecao(), motivo: "contato: 1 link(s) de contato", tentativas: 3 });
    expect(r.status).toBe(200);
    expect(f.semSiteSalvar).toHaveBeenCalledWith(ID, "refazer", null, "contato: 1 link(s) de contato", 3);
  });
  it("motivo obrigatório e sem contato", async () => {
    const f = fila();
    expect((await salvar(f, { estado: "refazer", tentativas: 3 })).status).toBe(400);
    expect((await salvar(f, { estado: "refazer", motivo: "  ", tentativas: 3 })).status).toBe(400);
    expect((await salvar(f, { estado: "refazer", motivo: "oi@estudio.example", tentativas: 3 })).status).toBe(400);
    expect(f.semSiteSalvar).not.toHaveBeenCalled();
  });
  it("respostas do banco: nao_aguarda e pedido_invalido viram 409", async () => {
    expect((await salvar(fila(linha, "nao_aguarda"), { estado: "refazer", motivo: "m", tentativas: 1 })).status).toBe(409);
    expect((await salvar(fila(linha, "pedido_invalido"), { estado: "refazer", motivo: "m", tentativas: 1 })).status).toBe(409);
  });
});

describe("filaSemSite: as duas chamadas de banco", () => {
  it("chama as funções com os parâmetros da migração e lê o resultado em lista ou objeto", async () => {
    const chamar = vi.fn(async (fn: string) => (fn === "hub_pacote_sem_site_ler" ? [linha] : { resultado: "ok" }));
    const q = filaSemSite(chamar as never);
    expect(await q.semSiteLer(ID)).toEqual(linha);
    expect(await q.semSiteSalvar(ID, "refazer", null, "m", 2)).toBe("ok");
    expect(chamar).toHaveBeenNthCalledWith(1, "hub_pacote_sem_site_ler", { p_pedido: ID });
    expect(chamar).toHaveBeenNthCalledWith(2, "hub_pacote_sem_site_salvar", { p_pedido: ID, p_estado: "refazer", p_pecas: null, p_motivo: "m", p_tentativas: 2 });
    expect(await filaSemSite((async () => []) as never).semSiteLer(ID)).toBeNull();
    expect(await filaSemSite((async () => null) as never).semSiteSalvar(ID, "refazer", null, "m", 1)).toBe("pedido_invalido");
  });
});

describe("a rota vai ao Worker: só imports relativos, sem React, IA nem acervo", () => {
  const RAIZ = resolve(__dirname, "../..");
  const PROIBIDOS = ["lib/pacotes/direcao-sem-site.ts", "lib/pacotes/revisao-sem-site.ts", "lib/pacotes/documentos-sem-site.daemon.tsx", "lib/pacotes/sem-site.daemon.tsx",
    "lib/pacotes/exemplos-sem-site.ts", "lib/pacotes/referencias.gen.json", "lib/pacotes/referencias.ts", "lib/pacotes/direcao-do-lead.ts", "lib/pacotes/prancheta.daemon.tsx", "lib/pacotes/revisao-site-assinatura.servidor.ts"];
  const entradas = async (arquivo: string) => Object.keys((await build({
    entryPoints: [resolve(RAIZ, arquivo)], bundle: true, write: false, metafile: true, platform: "neutral", format: "esm",
    jsx: "automatic", tsconfig: resolve(RAIZ, "tsconfig.json"), packages: "external", logLevel: "silent", loader: { ".css": "empty" },
  })).metafile!.inputs);

  it.each(["lib/agentes/rota-sem-site.ts", "lib/agentes/fila-sem-site.ts"])("%s não puxa React, IA, acervo nem o runner do daemon", async (arquivo) => {
    const lidos = await entradas(arquivo);
    expect(lidos.length).toBeGreaterThan(0);
    for (const p of PROIBIDOS) expect(lidos, p).not.toContain(p);
    expect(lidos.filter((l) => l.includes("node_modules"))).toEqual([]);
  }, 30_000);

  it("todo import dos dois arquivos é relativo (nada de `@/`, react, next ou IA)", () => {
    for (const nome of ["rota-sem-site.ts", "fila-sem-site.ts"]) {
      const fonte = readFileSync(resolve(__dirname, nome), "utf8");
      const imports = [...fonte.matchAll(/^\s*import\b[^;]*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
      expect(imports.length, nome).toBeGreaterThan(0);
      for (const i of imports) expect(i.startsWith("./") || i.startsWith("../"), `${nome}: ${i}`).toBe(true);
    }
  });

  it("o runner do daemon, ao contrário, puxa a revisão e o acervo (controle positivo)", async () => {
    const lidos = await entradas("lib/pacotes/sem-site.daemon.tsx");
    for (const p of ["lib/pacotes/revisao-sem-site.ts", "lib/pacotes/direcao-sem-site.ts", "lib/pacotes/referencias.ts"]) expect(lidos, p).toContain(p);
  }, 30_000);
});
