import { renderToStaticMarkup } from "react-dom/server";
import { LinksPagina } from "@/app/p/[token]/links/LinksPagina";
import { PresencaPagina } from "@/app/p/[token]/presenca/PresencaPagina";
import { CSP_DO_SITE } from "./csp-do-site";
import { urlDaFonte } from "./direcao";
import type { PecasSemSite } from "./pecas-sem-site";
import { lerDirecaoSemSite } from "./validar-direcao-sem-site.rota";

// Só do daemon (React no servidor para renderizar as duas páginas): o documento que a revisão (`revisao-sem-site.ts`) mede.

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Um documento completo: a mesma página, com noindex, a CSP da rota, UMA folha de fonte com display=swap e o pacote.css inline. */
export function documentoDaPeca(corpo: string, titulo: string, css: string, fonte: string | null): string {
  return [
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex, nofollow">',
    `<meta http-equiv="Content-Security-Policy" content="${esc(CSP_DO_SITE)}">`,
    `<title>${esc(titulo)} · Nexyo</title>`,
    fonte ? `<link rel="stylesheet" href="${esc(fonte)}">` : "",
    `<style>${css.replace(/<\/style/gi, "<\\/style")}</style></head><body>`,
    corpo,
    "</body></html>",
  ].join("");
}

/** As duas páginas, renderizadas como o Hub as serve, com a direção de `pecas.direcao`. Sem direção válida lança: não há página de reserva para renderizar. */
export function renderizarPecasSemSite(pecas: PecasSemSite, css: string): { presenca: string; links: string } {
  const direcao = lerDirecaoSemSite(pecas);
  if (!direcao) throw new Error("as peças não têm uma direção válida para renderizar");
  const fonte = urlDaFonte(direcao.visual.tipografia);
  return {
    presenca: documentoDaPeca(renderToStaticMarkup(<PresencaPagina presenca={pecas.presenca} direcao={direcao} />), "Diagnóstico da presença", css, fonte),
    links: documentoDaPeca(renderToStaticMarkup(<LinksPagina pagina={pecas.links} direcao={direcao} />), "Página de links proposta", css, fonte),
  };
}
