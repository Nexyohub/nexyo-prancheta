import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { exigirBancoForaDeProducao } from "./lib/supabase/trava-de-producao";
import { CSP_DO_SITE } from "./lib/pacotes/csp-do-site";

export const nextConfig: NextConfig = {
  /* Sem o indicador flutuante do Next em dev: ele entra nas capturas de docs/ui e cobre o canto da tab bar. */
  devIndicators: false,
  /* Páginas públicas da proposta e do relatório: fora de buscador (além do <meta robots> da rota) e sem Referer, porque o token mora na
     URL e o link do WhatsApp sai dali para outro site. */
  async headers() {
    return [
      // O service worker do Web Push: o navegador o confere a cada abertura, e uma cópia velha em cache seguraria o app numa versão antiga.
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/p/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      // O site proposto e as duas peças do lead sem site (/presenca e /links) levam a mesma CSP que a Prancheta revisou (lib/pacotes/csp-do-site.ts). Só em produção: o next dev
      // usa eval e websocket, que a política barra.
      ...(process.env.NODE_ENV === "production" ? [{ source: "/p/:token/:peca(site|presenca|links)", headers: [{ key: "Content-Security-Policy", value: CSP_DO_SITE }] }] : []),
      {
        source: "/r/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
  experimental: {
    // Só servidor: rastrear exceções SSR sem publicar fontes do cliente.
    serverSourceMaps: true,
    // O Router Cache do cliente nascia obsoleto (staleTimes.dynamic = 0 é o padrão do Next 16), então voltar a
    // uma aba já visitada refazia o request inteiro e pintava o skeleton de novo. 30 s reaproveita a navegação
    // imediata e revalida em segundo plano.
    staleTimes: { dynamic: 30, static: 180 },
  },
};

/**
 * O `next dev` não sobe apontando para o Supabase de produção (lib/supabase/trava-de-producao.ts): o .env.local já foi
 * carregado quando o Next avalia este arquivo, então a recusa acontece antes de qualquer requisição. O build de produção
 * (NODE_ENV=production) segue como sempre; os clientes repetem a conferência em tempo de execução.
 */
export default function config(phase: string): NextConfig {
  if (phase === PHASE_DEVELOPMENT_SERVER || process.env.NODE_ENV !== "production") {
    exigirBancoForaDeProducao(
      { NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL, CRM_SUPABASE_URL: process.env.CRM_SUPABASE_URL },
      phase === PHASE_DEVELOPMENT_SERVER ? "development" : process.env.NODE_ENV,
    );
  }
  return nextConfig;
}
