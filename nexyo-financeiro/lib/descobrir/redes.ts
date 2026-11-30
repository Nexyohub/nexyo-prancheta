/**
 * Descobrir · enriquecimento por redes sociais, pelo ScrapeCreators (https://api.scrapecreators.com, header `x-api-key`).
 *
 * Decisão do dono em 22/11/2026 ("usar o scraper"): vale SÓ para esta API e revoga, só para ela, a proibição antiga de
 * acessar o Instagram por script (README da prospecção). Endpoints conforme https://docs.scrapecreators.com:
 *   Instagram  GET /v1/instagram/profile?handle=
 *   TikTok     GET /v1/tiktok/profile?handle=
 *   LinkedIn   GET /v1/linkedin/company?url=
 *
 * Puro: decide QUAL perfil consultar e lê a resposta. Quem fala com a rede é `redes.servidor.ts`.
 */

export type Rede = "instagram" | "tiktok" | "linkedin";
export type Perfil = { rede: Rede; alvo: string };
export type DadosDaRede = { seguidores: number | null; posts: number | null; bio: string | null; linkDaBio: string | null };

const BASE = "https://api.scrapecreators.com";
export const URL_DA_REDE: Record<Rede, (alvo: string) => string> = {
  instagram: (h) => `${BASE}/v1/instagram/profile?handle=${encodeURIComponent(h)}`,
  tiktok: (h) => `${BASE}/v1/tiktok/profile?handle=${encodeURIComponent(h)}`,
  linkedin: (u) => `${BASE}/v1/linkedin/company?url=${encodeURIComponent(u)}`,
};

export const ROTULO_REDE: Record<Rede, string> = { instagram: "Instagram", tiktok: "TikTok", linkedin: "LinkedIn" };

/** O handle vai para a URL da API: só o que o Instagram/TikTok permitem num usuário. */
const HANDLE = /^[A-Za-z0-9._]{1,30}$/;

function doEndereco(v: string): Perfil | null {
  const m = v.match(/^(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(instagram|tiktok|linkedin)\.com\/(.*)$/i);
  if (!m) return null;
  const rede = m[1].toLowerCase() as Rede;
  const caminho = m[2].split(/[?#]/)[0].replace(/\/+$/, "");
  if (rede === "instagram") return HANDLE.test(caminho) ? { rede, alvo: caminho } : null;
  if (rede === "tiktok") {
    const h = caminho.replace(/^@/, "");
    return caminho.startsWith("@") && HANDLE.test(h) ? { rede, alvo: h } : null;
  }
  const empresa = caminho.match(/^company\/([A-Za-z0-9._%-]{1,100})$/);
  return empresa ? { rede, alvo: `https://www.linkedin.com/company/${empresa[1]}` } : null;
}

/** O perfil de um contato: o campo `instagram` (handle ou endereço) e, depois, o `site_url` quando é um perfil de rede. */
export function perfilDeRede(l: { instagram: string | null; site_url: string | null }): Perfil | null {
  const ig = (l.instagram ?? "").trim();
  if (ig) {
    const porEndereco = doEndereco(ig);
    if (porEndereco) return porEndereco;
    const h = ig.replace(/^@/, "");
    if (!/[/:]/.test(ig) && HANDLE.test(h)) return { rede: "instagram", alvo: h };
  }
  const site = (l.site_url ?? "").trim();
  return site ? doEndereco(site) : null;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const txt = (v: unknown, max = 300): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" ? (v as Obj) : null);

export function dadosDaRede(rede: Rede, json: unknown): DadosDaRede | null {
  const raiz = obj(json);
  if (!raiz) return null;
  let d: DadosDaRede;
  if (rede === "instagram") {
    const u = obj(obj(raiz.data)?.user);
    if (!u) return null;
    d = {
      seguidores: num(obj(u.edge_followed_by)?.count),
      posts: num(obj(u.edge_owner_to_timeline_media)?.count),
      bio: txt(u.biography),
      linkDaBio: txt(u.external_url, 500),
    };
  } else if (rede === "tiktok") {
    const u = obj(raiz.user);
    if (!u) return null;
    d = {
      seguidores: num(obj(raiz.stats)?.followerCount),
      posts: num(obj(raiz.stats)?.videoCount),
      bio: txt(u.signature),
      linkDaBio: txt(obj(u.bioLink)?.link, 500),
    };
  } else {
    d = { seguidores: num(raiz.followers), posts: null, bio: txt(raiz.description), linkDaBio: txt(raiz.website, 500) };
  }
  return d.seguidores === null && d.posts === null && !d.bio && !d.linkDaBio ? null : d;
}
