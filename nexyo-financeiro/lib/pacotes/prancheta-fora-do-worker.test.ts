import { resolve } from "node:path";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";

/**
 * O acervo de referências (`referencias.gen.json`, 1,6 MB) e o código que chama IA são só do daemon do Mac
 * (`prancheta.daemon.tsx`). Prova pelo grafo de imports do esbuild (o mesmo empacotador do Worker): nem o atalho do
 * daemon no Worker (`worker-daemon.ts`, com a rota `prancheta`), nem o orquestrador (Worker e VPS), nem a página pública
 * do site puxam esses arquivos.
 */

const RAIZ = resolve(__dirname, "../..");
const PROIBIDOS = [
  "lib/pacotes/referencias.gen.json",
  "lib/pacotes/referencias.ts",
  "lib/pacotes/direcao-do-lead.ts",
  "lib/pacotes/prancheta.daemon.tsx",
  "lib/pacotes/revisao-site-assinatura.servidor.ts",
  "lib/pacotes/concorrentes.servidor.ts",
];

async function entradas(arquivo: string): Promise<string[]> {
  const r = await build({
    entryPoints: [resolve(RAIZ, arquivo)], bundle: true, write: false, metafile: true, platform: "neutral", format: "esm",
    jsx: "automatic", tsconfig: resolve(RAIZ, "tsconfig.json"), packages: "external", logLevel: "silent",
    loader: { ".css": "empty" },
  });
  return Object.keys(r.metafile!.inputs);
}

describe("a Prancheta fica fora do bundle do Worker", () => {
  it.each(["worker-daemon.ts", "lib/pacotes/orquestrador.ts", "app/p/[token]/site/page.tsx"])("%s não importa o acervo nem a IA", async (arquivo) => {
    const lidos = await entradas(arquivo);
    expect(lidos.length).toBeGreaterThan(1);
    for (const p of PROIBIDOS) expect(lidos, p).not.toContain(p);
  }, 30_000);

  it("controle positivo: o caminho do daemon puxa o acervo e a IA (o teste enxerga o que procura)", async () => {
    const lidos = await entradas("lib/pacotes/prancheta.daemon.tsx");
    for (const p of ["lib/pacotes/referencias.gen.json", "lib/pacotes/direcao-do-lead.ts", "lib/pacotes/revisao-site-assinatura.servidor.ts"]) expect(lidos).toContain(p);
  }, 30_000);

  it("a rota `prancheta` do Worker entra no bundle do atalho do daemon", async () => {
    expect(await entradas("worker-daemon.ts")).toContain("lib/agentes/rota-da-prancheta.ts");
  }, 30_000);
});
