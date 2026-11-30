// A direção de design do lead SEM SITE, no daemon do Mac. Caminho PRÓPRIO (não passa pela Prancheta do site): o daemon
// (`agentes/daemon.mjs`) reconhece o pedido `pecas_sem_site_do_pacote` do papel producao-sites e chama o runner Node
// (`agentes/sem-site.mjs`), que empacota ESTE arquivo com o esbuild do dash e roda `pranchetaSemSite`. O resultado sai pela
// rota `sem-site` (`lib/agentes/rota-sem-site.ts`), que confere tudo de novo antes de gravar. Só o daemon importa este
// arquivo: ele puxa o acervo de referências (1,6 MB), a IA e o React do servidor, e nada disso entra no bundle do Worker.
import { MAX_TENTATIVAS, revisarSemSiteComRefacao, type FalhaDaGeracao, type GeradoSemSite, type LentesSemSite } from "./revisao-sem-site";
import { direcaoSemSite, type FatosDaDirecaoSemSite } from "./direcao-sem-site";
import { renderizarPecasSemSite } from "./documentos-sem-site.daemon";
import { ehPecasSemSite, type PecasSemSite } from "./pecas-sem-site";
import type { ItemDoAcervo } from "./referencias";
import type { FraseDoPerfil } from "./perfil-instagram";
// O filtro das legendas do perfil (o runner o usa ANTES de gravar as frases pela rota), exportado para não importar outro arquivo TS.
export { frasesDoPerfil } from "./perfil-instagram";
import { bioLimpa, materialDaBio, resumoDoErro } from "./validar-direcao-sem-site.rota";
// A IA do daemon (`claude -p` na assinatura, sem ferramentas), exportada para o runner não importar outro arquivo TS.
export { iaPelaAssinatura } from "./revisao-site-assinatura.servidor";

/** O que o Hub entrega ao daemon (`hub_pacote_sem_site_ler`, via a rota `sem-site`): sem telefone nem e-mail. A bio vai só para a IA e para a revisão. */
export type EntradaSemSite = {
  pecas: PecasSemSite; nome: string; segmento: string; bio: string | null; faixa: string | null; tentativa?: number; estetica?: string[];
  /** As frases do perfil do Instagram guardadas para o lead (`hub_lead_perfil_instagram`), com a fonte; ausente = só a bio. */
  perfil?: FraseDoPerfil[] | null;
  /** Os motivos dos ciclos anteriores que reprovaram (laço automático, 20270124): a IA já os recebe na 1ª tentativa. */
  historico?: string[];
};
export type DepsSemSite = {
  ia: (prompt: string) => Promise<string>;
  /** O pacote.css da página, em texto (o runner lê do disco): o documento revisado é o mesmo visual da página. */
  css: string;
  indice?: ItemDoAcervo[];
  /** Grava a tentativa no banco ANTES de cada chamada de IA; se lançar, a IA não roda e `RegistroDaTentativaFalhou` sobe. */
  antes?: (tentativa: number) => Promise<void>;
  /** Confere que a fonte carrega no Google Fonts (padrão: a folha `css2`). Injetável nos testes. */
  fonteCarrega?: (familia: string) => Promise<boolean>;
};
export type ResultadoSemSite =
  | { estado: "aprovado"; pecas: PecasSemSite; motivo: string; tentativas: number; lentes: LentesSemSite; chamadasIa: number }
  | { estado: "refazer"; motivo: string; tentativas: number; chamadasIa: number };

/**
 * O laço inteiro de UM lead: até 3 tentativas (`MAX_TENTATIVAS`), cada uma com 1 chamada de direção e 1 de revisão, no máximo
 * 6 chamadas por lead na assinatura. Devolve as peças com a direção aprovada ou `refazer` com o motivo. Nunca um visual
 * sem aprovação, nunca uma exceção por falha da IA (ela vira tentativa).
 */
export async function pranchetaSemSite(entrada: EntradaSemSite, deps: DepsSemSite): Promise<ResultadoSemSite> {
  if (!ehPecasSemSite(entrada.pecas)) throw new Error("a entrada não traz as peças do lead sem site");
  const base = entrada.pecas;
  // defesa em profundidade: o Hub já limpa a bio, mas nenhum prompt (direção ou revisão) recebe bio com contato
  const bio = bioLimpa(entrada.bio);
  const faixa = entrada.faixa ?? base.presenca.faixa?.rotulo ?? null;
  // Régua B (25/11, dono: "Sem versão magra"): a apresentação e o bloco "O que a bio diz" só saem de frase citável da bio, e a
  // página só fica pronta com material para ficar rica. Abaixo da régua: `refazer` sem gastar IA; com o perfil já lido, o banco pula o
  // lead (sem_material, 20270124), nunca vai a humano.
  const perfil = Array.isArray(entrada.perfil) && entrada.perfil.length ? entrada.perfil : null;
  const material = materialDaBio(bio, perfil);
  if (!material.suficiente) {
    return { estado: "refazer", motivo: material.motivo, tentativas: 1, chamadasIa: 0 };
  }
  let chamadasIa = 0;
  const ia = async (prompt: string) => { chamadasIa += 1; return deps.ia(prompt); };
  const fatos: FatosDaDirecaoSemSite = {
    nome: entrada.nome, segmento: entrada.segmento, bio, faixa, perfil,
    linkNaBio: base.presenca.itens.some((i) => i.id === "link_na_bio" && i.tem), estetica: entrada.estetica,
    estadoDosItens: Object.fromEntries(base.presenca.itens.map((i) => [i.id, i.tem])),
  };

  const gerar = async (motivos: string[]): Promise<GeradoSemSite | FalhaDaGeracao> => {
    const d = await direcaoSemSite(fatos, { ia, motivos, indice: deps.indice, fonteCarrega: deps.fonteCarrega });
    if (!d.ok) return { falha: d.motivos };
    try {
      return { direcao: d.direcao, ...renderizarPecasSemSite({ ...base, direcao: d.direcao }, deps.css) };
    } catch (e) {
      return { falha: [`a página não renderizou: ${resumoDoErro(e)}`] };
    }
  };
  const historico = (Array.isArray(entrada.historico) ? entrada.historico : []).filter((m) => typeof m === "string" && m.trim()).slice(-5).map((m) => `ciclo anterior: ${m}`);
  const r = await revisarSemSiteComRefacao(gerar, { nome: entrada.nome, segmento: entrada.segmento, bio, faixa, perfil }, { ia, antes: deps.antes, motivos: historico });
  if (r.estado === "aprovado") return { estado: "aprovado", pecas: { ...base, direcao: r.direcao }, motivo: r.motivo, tentativas: r.tentativas, lentes: r.lentes, chamadasIa };
  return { estado: "refazer", motivo: r.motivo, tentativas: Math.min(r.tentativas, MAX_TENTATIVAS), chamadasIa };
}
