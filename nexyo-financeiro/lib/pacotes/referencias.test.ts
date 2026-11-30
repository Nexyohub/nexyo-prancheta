import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { DESTINO, montarReferencias } from "../../scripts/empacotar-referencias.mjs";
import { NICHOS, escolherReferencias, nichoDoSegmento, type ItemDoAcervo } from "./referencias";

const item = (o: Partial<ItemDoAcervo> & { dominio: string }): ItemDoAcervo => ({
  url: `https://${o.dominio}/`, categorias: [], nicho: "outros", estilos: [], ...o,
});

const INDICE: ItemDoAcervo[] = [
  item({ dominio: "adv-um.com", categorias: ["legal"], nicho: "advocacia", estilos: ["corporate"] }),
  item({ dominio: "adv-dois.com", categorias: ["legal"], nicho: "advocacia", estilos: ["bold"], conceitos: ["tech-neon"] }),
  item({ dominio: "adv-tres.com", categorias: ["legal"], nicho: "advocacia", estilos: ["corporate", "calm"] }),
  item({ dominio: "arq-editorial.com", categorias: ["architecture"], nicho: "arquitetura", estilos: ["editorial", "elegant"], conceitos: ["editorial", "minimal-suico"] }),
  item({ dominio: "loja-neon.com", categorias: ["ecommerce"], nicho: "comercio", estilos: ["playful"], conceitos: ["tech-neon"] }),
  item({ dominio: "saas-bold.com", categorias: ["saas"], nicho: "tech", estilos: ["bold", "futuristic"] }),
];
const SOBRIOS = new Set(["editorial", "minimal-suico", "corporate", "calm", "elegant", "minimal"]);

describe("escolherReferencias", () => {
  it("advocacia com site sóbrio recebe ao menos 1 referência de outra categoria com sinal sóbrio ou editorial", () => {
    const r = escolherReferencias({ segmento: "advocacia", sinaisDoSiteAtual: ["sóbrio"] }, 3, INDICE);
    expect(r).toHaveLength(3);
    const fora = r.filter((x) => x.nicho !== "advocacia");
    expect(fora.length).toBeGreaterThanOrEqual(1);
    expect(fora.some((x) => [...x.estilos, ...(x.conceitos ?? [])].some((s) => SOBRIOS.has(s)))).toBe(true);
    expect(fora[0].dominio).toBe("arq-editorial.com");
  });

  it("não repete referência e é determinístico", () => {
    const lead = { segmento: "advocacia", sinaisDoSiteAtual: ["sobrio", "editorial"] };
    const a = escolherReferencias(lead, 4, [...INDICE, INDICE[0]]);
    expect(new Set(a.map((x) => x.url)).size).toBe(a.length);
    expect(escolherReferencias(lead, 4, [...INDICE].reverse())).toEqual(a);
  });

  it("índice vazio devolve []", () => {
    expect(escolherReferencias({ segmento: "advocacia" }, 3, [])).toEqual([]);
  });

  it("sem sinais ainda devolve do nicho e uma de fora", () => {
    const r = escolherReferencias({ segmento: "advocacia" }, 3, INDICE);
    expect(r.some((x) => x.nicho !== "advocacia")).toBe(true);
    expect(r.some((x) => x.nicho === "advocacia")).toBe(true);
  });

  it("com o acervo empacotado de verdade, advocacia sóbria recebe 3 sem repetir e ao menos 1 de fora", () => {
    const r = escolherReferencias({ segmento: "advocacia", sinaisDoSiteAtual: ["sobrio"] });
    expect(r).toHaveLength(3);
    expect(new Set(r.map((x) => x.url)).size).toBe(3);
    expect(r.some((x) => x.nicho !== "advocacia")).toBe(true);
  });
});

describe("nichoDoSegmento", () => {
  // O acervo mora em `agentes/`, fora de `nexyo-financeiro`: a VPS só recebe esta pasta e o tsc do build lê os testes.
  // Por isso o caminho é montado em tempo de execução (o tsc não o resolve) e o teste pula onde `agentes/` não existe.
  const LIB_DO_ACERVO = resolve(__dirname, "../../../agentes/producao-sites/referencias/lib.mjs");
  it.skipIf(!existsSync(LIB_DO_ACERVO))("usa o mesmo mapa de nichos do acervo", async () => {
    const { NICHOS: NICHOS_DO_ACERVO } = await import(pathToFileURL(LIB_DO_ACERVO).href);
    expect(NICHOS).toEqual(NICHOS_DO_ACERVO);
  });
  it("aceita nicho, categoria e acento", () => {
    expect(nichoDoSegmento("Advocacia")).toBe("advocacia");
    expect(nichoDoSegmento("clínicas")).toBe("clinicas");
    expect(nichoDoSegmento("legal")).toBe("advocacia");
    expect(nichoDoSegmento("padaria de bairro")).toBe("outros");
  });
});

describe("referencias.gen.json", () => {
  it("tem menos de 2 MB", () => {
    expect(statSync(DESTINO).size).toBeLessThan(2 * 1024 * 1024);
  });
  it("é igual ao que o script gera hoje a partir do acervo", () => {
    expect(readFileSync(DESTINO, "utf8"), "rode: node scripts/empacotar-referencias.mjs").toBe(montarReferencias(resolve(__dirname, "../../..")));
  });
});
