import { CATALOGO_GERADO } from "./catalogo.gen";

export type PapelDeRuntime = {
  id: string;
  /** `null` = `agentes/permissoes.json` não declara este papel. */
  modelo: string | null;
  ferramentas: string[];
  /** `null` = não existe `agentes/<papel>.md`. */
  prompt: string | null;
  /** O daemon só roda papel declarado em `permissoes.json`. */
  declarado: boolean;
};
export type AgenteDeDesenvolvimento = { nome: string; modelo: string | null; descricao: string | null };
export type CatalogoGerado = {
  servidor: string | null;
  base: string | null;
  papeis: Omit<PapelDeRuntime, "declarado">[];
  equipe: AgenteDeDesenvolvimento[];
};
/** `interno` = a org e o papel podem ler os prompts e a equipe de desenvolvimento (são da Nexyo, não do cliente). */
export type Catalogo = { servidor: string | null; base: string | null; papeis: PapelDeRuntime[]; equipe: AgenteDeDesenvolvimento[]; interno: boolean };

/**
 * Papéis que o plano do Hub cita e que ainda não têm definição versionada; a tela mostra a falta em vez de escondê-los.
 * Vazio desde 23/11: o "designer" virou a Prancheta (`producao-sites`), declarada em `agentes/permissoes.json`.
 */
export const PAPEIS_PREVISTOS: readonly string[] = [];

export function montarCatalogoDaTela(gerado: CatalogoGerado, previstos: readonly string[] = PAPEIS_PREVISTOS): Catalogo {
  const declarados = gerado.papeis.map((p) => ({ ...p, declarado: true }));
  const faltando = previstos
    .filter((id) => !gerado.papeis.some((p) => p.id === id))
    .map((id) => ({ id, modelo: null, ferramentas: [], prompt: null, declarado: false }));
  return { servidor: gerado.servidor, base: gerado.base, papeis: [...declarados, ...faltando], equipe: gerado.equipe, interno: true };
}

export const catalogoDaTela = (): Catalogo => montarCatalogoDaTela(CATALOGO_GERADO);

/**
 * Os prompts citam clientes da Nexyo, a gestora e o formato da defesa contra injeção; a equipe `nexyo-*` é de quem constrói o Hub.
 * Fora da org da Nexyo (`NEXYO_ORG_ID`) e de quem configura agente, saem modelo e ferramentas, nunca o texto. Sem a variável, ninguém lê.
 */
export function recortarCatalogo(c: Catalogo, interno: boolean): Catalogo {
  if (interno) return c;
  return { ...c, base: null, equipe: [], papeis: c.papeis.map((p) => ({ ...p, prompt: null })), interno: false };
}

export const podeLerInterno = (orgId: string, podeConfigurar: boolean, orgDaNexyo = process.env.NEXYO_ORG_ID) =>
  podeConfigurar && !!orgDaNexyo && orgId === orgDaNexyo;

export { nomeDoPapel } from "./nomes";
