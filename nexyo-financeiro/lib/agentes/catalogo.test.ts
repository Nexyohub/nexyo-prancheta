import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { catalogoDaTela, montarCatalogoDaTela, podeLerInterno, recortarCatalogo } from "./catalogo";
import { CATALOGO_GERADO } from "./catalogo.gen";
import { MASCOTES, MASCOTE_DE_DESENVOLVIMENTO, MASCOTE_DE_RUNTIME, imagemDoMascote, mascoteDe } from "./mascotes";
import { DESTINO, montarCatalogo } from "../../scripts/gerar-catalogo-agentes.mjs";

const dash = resolve(__dirname, "..", "..");

describe("catalogo.gen.ts", () => {
  it("é igual ao que o script gera hoje a partir de agentes/ e .claude/agents/", () => {
    expect(readFileSync(DESTINO, "utf8"), "rode: node scripts/gerar-catalogo-agentes.mjs").toBe(montarCatalogo());
  });

  it("traz os papéis de permissoes.json com prompt, e a equipe com modelo", () => {
    expect(CATALOGO_GERADO.papeis.map((p) => p.id)).toEqual(["prospector", "qualificador", "redator", "atendente", "geral", "aurora", "producao-sites"]);
    for (const p of CATALOGO_GERADO.papeis) {
      expect(p.prompt, p.id).toBeTruthy();
      expect(p.ferramentas.length, p.id).toBeGreaterThan(0);
    }
    expect(CATALOGO_GERADO.base).toBeTruthy();
    expect(CATALOGO_GERADO.equipe.length).toBeGreaterThan(0);
    for (const a of CATALOGO_GERADO.equipe) expect(a.modelo, a.nome).toMatch(/^(haiku|sonnet|opus)$/);
  });
});

describe("catálogo da tela", () => {
  it("a Prancheta (producao-sites) é declarada, com opus e prompt; o antigo designer não aparece mais como previsto", () => {
    const papeis = catalogoDaTela().papeis;
    expect(papeis.find((p) => p.id === "producao-sites")).toMatchObject({ modelo: "opus", declarado: true });
    expect(papeis.find((p) => p.id === "producao-sites")?.prompt).toMatch(/Prancheta/);
    expect(papeis.some((p) => p.id === "designer")).toBe(false);
    expect(papeis.every((p) => p.declarado)).toBe(true);
  });

  it("papel previsto sem definição aparece como não declarado", () => {
    const c = montarCatalogoDaTela({ ...CATALOGO_GERADO, papeis: [] }, ["designer"]);
    expect(c.papeis).toEqual([{ id: "designer", modelo: null, ferramentas: [], prompt: null, declarado: false }]);
  });

  it("papel previsto que ganhou definição deixa de ser duplicado", () => {
    const c = montarCatalogoDaTela({ ...CATALOGO_GERADO, papeis: [{ id: "designer", modelo: "sonnet", ferramentas: ["x"], prompt: "p" }] }, ["designer"]);
    expect(c.papeis).toEqual([{ id: "designer", modelo: "sonnet", ferramentas: ["x"], prompt: "p", declarado: true }]);
  });
});

describe("recorte do que é interno da Nexyo", () => {
  it("fora da org da Nexyo saem prompts, regras de base e equipe; ficam modelo e ferramentas", () => {
    const c = recortarCatalogo(catalogoDaTela(), false);
    expect(c.interno).toBe(false);
    expect(c.base).toBeNull();
    expect(c.equipe).toEqual([]);
    expect(c.papeis.every((p) => p.prompt === null)).toBe(true);
    expect(c.papeis.find((p) => p.id === "redator")?.ferramentas.length).toBeGreaterThan(0);
    expect(JSON.stringify(c)).not.toMatch(/Setti|Marcela|DADO_/);
  });

  it("o catálogo gerado não entra no bundle do cliente: nenhum módulo do cliente importa valor de catalogo.ts", () => {
    for (const f of ["app/crm/agentes/AgentesView.tsx", "app/crm/agentes/AgentesAoVivo.tsx", "lib/agentes/aoVivo.ts", "lib/agentes/mascotes.ts"]) {
      const fonte = readFileSync(resolve(__dirname, "../..", f), "utf8");
      expect(fonte, f).not.toMatch(/import\s+(?!type\b)[^;]*from\s+"(?:@\/lib\/agentes|\.)\/catalogo(?:\.gen)?"/);
    }
  });

  it("só lê o interno quem configura agente na org da Nexyo; sem a variável, ninguém", () => {
    expect(podeLerInterno("org-a", true, "org-a")).toBe(true);
    expect(podeLerInterno("org-a", false, "org-a")).toBe(false);
    expect(podeLerInterno("org-b", true, "org-a")).toBe(false);
    expect(podeLerInterno("org-a", true, undefined)).toBe(false);
    expect(podeLerInterno("org-a", true, "")).toBe(false);
  });
});

describe("mascotes", () => {
  it("todo mascote tem arquivo em public/agentes, e nenhum arquivo sobra sem mascote", () => {
    for (const m of MASCOTES) expect(existsSync(resolve(dash, "public", imagemDoMascote(m).slice(1))), m).toBe(true);
    const arquivos = readdirSync(resolve(dash, "public/agentes")).filter((f) => f.endsWith(".webp")).map((f) => f.replace(/\.webp$/, ""));
    expect(arquivos.sort()).toEqual([...MASCOTES].sort());
  });

  it("todo papel e todo agente da equipe tem mascote próprio no mapa", () => {
    for (const p of catalogoDaTela().papeis) expect(Object.hasOwn(MASCOTE_DE_RUNTIME, p.id), p.id).toBe(true);
    for (const a of CATALOGO_GERADO.equipe) expect(Object.hasOwn(MASCOTE_DE_DESENVOLVIMENTO, a.nome), a.nome).toBe(true);
  });

  it("segue o elenco combinado e cai no Atlas para quem não conhece", () => {
    expect(mascoteDe("prospector")).toBe("radar");
    expect(mascoteDe("qualificador")).toBe("radar");
    expect(mascoteDe("atendente")).toBe("farol");
    expect(mascoteDe("nexyo-banco")).toBe("forja");
    expect(mascoteDe("nexyo-seguranca")).toBe("escudo");
    expect(mascoteDe("nexyo-deploy")).toBe("farol");
    expect(mascoteDe("constructor")).toBe("atlas");
  });
});
