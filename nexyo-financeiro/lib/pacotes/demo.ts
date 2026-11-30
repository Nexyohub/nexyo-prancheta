import type { Necessidade, TipoDeNecessidade } from "@/lib/descobrir/fila";
import { validarVisualDoSite, type EstiloDaPeca, type VisualDoSite } from "./direcao";

/**
 * A demonstração do pacote, como a página pública (`/p/<token>/demo`) a renderiza: a solução para a necessidade
 * principal do lead, em um de quatro formatos. Desde a Etapa 2 (24/11) ela é ESCRITA pela IA no daemon (`escrito.ts`) a
 * partir do `material` e conferida pelas travas; o código só põe empresa, nicho e visual. Não há gerador por código.
 */

/** A necessidade que a demo responde. `fonte`: uma fonte do material (ou nula). */
export type NecessidadeDaDemo = { tipo: TipoDeNecessidade; titulo: string; evidencia: string | null; fonte: string | null; gravidade: 1 | 2 | 3 };
/** O que a demo herda do estilo da peça. Opcional: só demos antigas o têm. */
export type EstiloDaDemo = Pick<EstiloDaPeca, "acento" | "densidade" | "entrada">;
/** `visual`: a MESMA direção visual do site do lead (sem o `tom`). Ausente = a demo de sempre (Noite). */
type Base = { versao: 1; empresa: string; nicho?: string; necessidade: NecessidadeDaDemo; estilo?: EstiloDaDemo; visual?: VisualDoSite };

export type PerguntaDoModelo = { pergunta: string };
/** `fonte` nula só no transbordo: resposta com fato diz de onde o fato veio. */
export type RespostaDoAgente = { pergunta: string; resposta: string; fonte: string | null; transbordo: boolean };
export type DemoAgente = Base & { tipo: "agente_whatsapp"; perguntas: PerguntaDoModelo[]; respostas: RespostaDoAgente[] };
export type DemoPlataforma = Base & { tipo: "plataforma"; modelo: "agendamento" | "checkout"; ilustrativo: true; passos: string[]; servicos: string[] };
export type DemoSistema = Base & { tipo: "sistema_orcamento"; ilustrativo: true; campos: string[]; andamento: string[] };
export type DemoSiteFalha = Base & {
  tipo: "site_antes_depois";
  antes: { titulo: string; evidencia: string | null; fonte: string | null };
  depois: { ilustrativo: true; itens: string[] };
};
export type Demo = DemoAgente | DemoPlataforma | DemoSistema | DemoSiteFalha;

/** A conversa do agente abre com a primeira pergunta já respondida: o palco nunca fica vazio (dono, 25/11). */
export const perguntasAbertas = (demo: Demo): number[] => (demo.tipo === "agente_whatsapp" && demo.perguntas.length > 0 ? [0] : []);

/** A resposta da conversa quando a pergunta não tem resposta pronta (a página a mostra no transbordo). */
export const RESPOSTA_DE_TRANSBORDO = "Vou chamar alguém da equipe para responder isso.";

/** A direção visual que a página aplica: a gravada, conferida de novo na leitura. */
export const visualDaDemo = (demo: Demo): VisualDoSite | null => (demo.visual ? validarVisualDoSite(demo.visual) : null);

/**
 * RÉGUA DA NECESSIDADE PRINCIPAL (o achado que a mensagem e o quadro destacam): maior gravidade; no empate, agente >
 * plataforma > sistema > site_falha; persistindo o empate, a primeira da lista.
 */
export const ORDEM_DE_DESEMPATE: TipoDeNecessidade[] = ["agente", "plataforma", "sistema", "site_falha"];

export function necessidadePrincipal(necessidades: Necessidade[]): Necessidade | null {
  let melhor: Necessidade | null = null;
  for (const n of necessidades) {
    if (!melhor || n.gravidade > melhor.gravidade
      || (n.gravidade === melhor.gravidade && ORDEM_DE_DESEMPATE.indexOf(n.tipo) < ORDEM_DE_DESEMPATE.indexOf(melhor.tipo))) melhor = n;
  }
  return melhor;
}

/** A demo gravada tem o que mostrar? Só a de "antes e depois" sem item no "depois" não tem (não vai na mensagem). */
export function demoTemConteudo(demo: unknown): boolean {
  if (!demo || typeof demo !== "object") return true;
  const d = demo as { tipo?: unknown; depois?: { itens?: unknown } };
  if (d.tipo !== "site_antes_depois") return true;
  return Array.isArray(d.depois?.itens) && d.depois.itens.length > 0;
}
