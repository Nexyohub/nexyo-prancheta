/**
 * A estética do site ATUAL do lead, lida do HTML: as cores mais usadas (theme-color primeiro) e as famílias de fonte.
 * É DADO para a IA da direção visual (TUDO IA, dono 25/11): o código não escolhe nada com isto, só lê e entrega.
 * Preto e branco puros saem (todo site tem; não dizem nada da marca). Nome de fonte com caractere fora do comum sai
 * (o nome vai para o pedido da IA como texto).
 */
export type EsteticaDoSite = { cores: string[]; fontes: string[] };

const GENERICAS = new Set(["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-sans-serif", "ui-serif", "ui-monospace",
  "inherit", "initial", "unset", "arial", "helvetica", "helvetica neue", "times", "times new roman", "georgia", "verdana", "tahoma",
  "segoe ui", "roboto", "-apple-system", "blinkmacsystemfont", "apple color emoji", "segoe ui emoji", "segoe ui symbol", "noto color emoji", "sans", "var"]);
const NOME_DE_FONTE = /^[A-Za-z][A-Za-z0-9 ]{1,38}[A-Za-z0-9]$/;

/** #rgb, #rrggbb ou #rrggbbaa em #rrggbb minúsculo; `null` se não for cor. */
function hex6(c: string): string | null {
  const h = c.toLowerCase().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/.test(h)) return `#${[...h].map((x) => x + x).join("")}`;
  if (/^[0-9a-f]{6}([0-9a-f]{2})?$/.test(h)) return `#${h.slice(0, 6)}`;
  return null;
}

export function esteticaDoHtml(html: string): EsteticaDoSite {
  const contagem = new Map<string, number>();
  const somar = (c: string | null, peso = 1) => { if (c && c !== "#ffffff" && c !== "#000000") contagem.set(c, (contagem.get(c) ?? 0) + peso); };
  const tema = /<meta[^>]+name=["']theme-color["'][^>]*content=["'](#[0-9a-f]{3,8})["']/i.exec(html) ?? /<meta[^>]+content=["'](#[0-9a-f]{3,8})["'][^>]*name=["']theme-color["']/i.exec(html);
  if (tema) somar(hex6(tema[1]), 1000);
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join("\n") + "\n" + [...html.matchAll(/style=["']([^"']*)["']/gi)].map((m) => m[1]).join(";");
  for (const m of css.matchAll(/#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-z])/gi)) somar(hex6(m[1]));
  const cores = [...contagem.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c).slice(0, 6);

  const fontes: string[] = [];
  const porFonte = (nome: string) => {
    const n = nome.trim().replace(/^["']|["']$/g, "").replace(/\+/g, " ").trim();
    if (!NOME_DE_FONTE.test(n) || GENERICAS.has(n.toLowerCase()) || fontes.some((f) => f.toLowerCase() === n.toLowerCase())) return;
    fontes.push(n);
  };
  for (const m of html.matchAll(/fonts\.googleapis\.com\/css2?\?([^"'\s>]+)/gi)) {
    for (const f of m[1].replace(/&amp;/g, "&").matchAll(/family=([^:&]+)/g)) porFonte(decodeURIComponent(f[1]));
  }
  for (const m of css.matchAll(/font-family\s*:\s*([^;}]+)/gi)) {
    // só a 1ª família de cada declaração é a da marca; as outras são reserva
    const primeira = m[1].split(",")[0];
    if (/[<>{}]/.test(primeira)) continue;
    porFonte(primeira);
  }
  return { cores, fontes: fontes.slice(0, 4) };
}
