import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";

/**
 * A direção por lead sem site (`direcao-sem-site.ts`, que puxa o acervo de 1,6 MB e monta o pedido da IA), a revisão e o
 * render do daemon são só do Mac. Prova pelo grafo de imports do esbuild (o mesmo empacotador do Worker): nem o atalho do
 * daemon no Worker, nem o orquestrador, nem as páginas públicas (que usam só a validação leve da rota) puxam esses arquivos.
 */

const RAIZ = resolve(__dirname, "../..");
const PROIBIDOS = [
  "lib/pacotes/direcao-sem-site.ts",
  "lib/pacotes/revisao-sem-site.ts",
  "lib/pacotes/documentos-sem-site.daemon.tsx",
  "lib/pacotes/sem-site.daemon.tsx",
  "lib/pacotes/exemplos-sem-site.ts",
  "lib/pacotes/referencias.gen.json",
  "lib/pacotes/referencias.ts",
  "lib/pacotes/direcao-do-lead.ts",
  "lib/pacotes/prancheta.daemon.tsx",
  "lib/pacotes/revisao-site-assinatura.servidor.ts",
];

async function entradas(arquivo: string): Promise<string[]> {
  const r = await build({
    entryPoints: [resolve(RAIZ, arquivo)], bundle: true, write: false, metafile: true, platform: "neutral", format: "esm",
    jsx: "automatic", tsconfig: resolve(RAIZ, "tsconfig.json"), packages: "external", logLevel: "silent",
    loader: { ".css": "empty" },
  });
  return Object.keys(r.metafile!.inputs);
}

describe("a direção por lead sem site fica fora do bundle do Worker", () => {
  it.each(["worker-daemon.ts", "lib/agentes/rota-sem-site.ts", "lib/agentes/fila-sem-site.ts", "lib/agentes/rotas-do-daemon.ts", "lib/pacotes/orquestrador.ts", "app/p/[token]/presenca/page.tsx", "app/p/[token]/links/page.tsx", "lib/pacotes/validar-direcao-sem-site.rota.ts"])(
    "%s não importa o acervo, a IA, a revisão nem o render do daemon", async (arquivo) => {
      const lidos = await entradas(arquivo);
      expect(lidos.length).toBeGreaterThan(0);
      for (const p of PROIBIDOS) expect(lidos, p).not.toContain(p);
    }, 30_000);

  it("as páginas usam a validação leve da rota (o teste enxerga o que procura)", async () => {
    for (const pagina of ["app/p/[token]/presenca/page.tsx", "app/p/[token]/links/page.tsx"]) {
      expect(await entradas(pagina), pagina).toContain("lib/pacotes/validar-direcao-sem-site.rota.ts");
    }
  }, 30_000);

  it("controle positivo: o runner do daemon puxa a direção, a revisão e o render", async () => {
    const lidos = await entradas("lib/pacotes/sem-site.daemon.tsx");
    for (const p of ["lib/pacotes/direcao-sem-site.ts", "lib/pacotes/revisao-sem-site.ts", "lib/pacotes/documentos-sem-site.daemon.tsx", "lib/pacotes/referencias.gen.json"]) expect(lidos, p).toContain(p);
  }, 30_000);

  it("controle positivo: o caminho do daemon puxa o acervo, a IA, a revisão e o render", async () => {
    const lidos = await entradas("lib/pacotes/documentos-sem-site.daemon.tsx");
    for (const p of ["app/p/[token]/presenca/PresencaPagina.tsx", "lib/pacotes/validar-direcao-sem-site.rota.ts"]) expect(lidos).toContain(p);
    const direcao = await entradas("lib/pacotes/direcao-sem-site.ts");
    for (const p of ["lib/pacotes/referencias.gen.json", "lib/pacotes/referencias.ts"]) expect(direcao).toContain(p);
    expect(await entradas("lib/pacotes/revisao-sem-site.ts")).toContain("lib/pacotes/revisao-site.ts");
  }, 30_000);

  it("o arquivo do Worker não declara import de React, IA nem acervo (conferência pelo texto, não só pelo grafo)", () => {
    const fonte = readFileSync(resolve(RAIZ, "lib/pacotes/validar-direcao-sem-site.rota.ts"), "utf8");
    expect(fonte).not.toMatch(/from\s+["'](?:react|@anthropic-ai|@\/)/);
  });
});
