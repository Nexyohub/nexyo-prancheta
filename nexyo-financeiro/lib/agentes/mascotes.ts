import { PAPEL_DO_AGENTE } from "@/lib/hub/agente-do-hub";

/**
 * Um mascote por agente (arquivos em `public/agentes/<mascote>.webp`, 256 px, fundo transparente).
 * São os 15 da plataforma da consultoria Nexyo (v3), aprovados pelo dono em 21/11, mais a Prancheta (25/11). Quem não está no mapa cai no Atlas, o coordenador.
 */
export const MASCOTES = [
  "atlas", "radar", "balanca", "pena", "lupa", "lumi", "prisma", "ritmo", "cofre", "abaco", "forja", "bussola", "escudo", "trilho", "farol", "prancheta",
] as const;
export type Mascote = (typeof MASCOTES)[number];

export const MASCOTE_DO_COORDENADOR: Mascote = "atlas";

/** Papéis que o daemon do Claude atende. O qualificador é um subagente do Radar. */
export const MASCOTE_DE_RUNTIME: Record<string, Mascote> = {
  geral: "atlas", [PAPEL_DO_AGENTE]: "atlas", prospector: "radar", qualificador: "radar", redator: "pena", atendente: "farol", "producao-sites": "prancheta",
};

/** A equipe `nexyo-*` que constrói o Hub: os sete de produto são subagentes da Forja; segurança é o Escudo e deploy é o Farol. */
export const MASCOTE_DE_DESENVOLVIMENTO: Record<string, Mascote> = {
  "nexyo-frontend": "forja", "nexyo-banco": "forja", "nexyo-auth": "forja", "nexyo-apis": "forja", "nexyo-whatsapp": "forja",
  "nexyo-prospeccao": "forja", "nexyo-agentes-runtime": "forja", "nexyo-prancheta": "prancheta", "nexyo-seguranca": "escudo", "nexyo-deploy": "farol",
};

/** Liga os mascotes nos vazios das telas. Ligado em 21/11, com os 15 mascotes da identidade Nexyo (16 com a Prancheta, 25/11). */
export const MASCOTES_NOS_VAZIOS = true;

export const imagemDoMascote = (m: Mascote) => `/agentes/${m}.webp`;

export function mascoteDe(agente: string): Mascote {
  return (Object.hasOwn(MASCOTE_DE_RUNTIME, agente) ? MASCOTE_DE_RUNTIME[agente] : undefined)
    ?? (Object.hasOwn(MASCOTE_DE_DESENVOLVIMENTO, agente) ? MASCOTE_DE_DESENVOLVIMENTO[agente] : undefined)
    ?? MASCOTE_DO_COORDENADOR;
}
