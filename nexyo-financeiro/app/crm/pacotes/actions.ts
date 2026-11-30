"use server";

import { revalidatePath } from "next/cache";
import { invalidarCache } from "@/lib/crm/data";
import { contextoDaOrg } from "@/lib/crm/org";
import { SemPermissao, exigir, fraseSemPermissao } from "@/lib/crm/permissoes";
import { depsDoPacote } from "@/lib/pacotes/disparo";
import { PacoteEmGeracao, PacoteJaEnviado, PacoteNaoRefazivel } from "@/lib/pacotes/orquestrador";
import { PacoteAutomaticoDesligado } from "@/lib/pacotes/desligado";
import { aguardarDirecaoSemSite, ehEtapa } from "@/lib/pacotes/repositorio";
import { PacoteMensagemJaReaberta, refazerDoQuadro } from "@/lib/pacotes/refazer";
import { marcarEnviado } from "@/lib/quadro-pacotes/envio";
import { linkDoWhatsappDoPacote, publicarERelerRevisao, riscosDoPacote as lerRiscos, type BancoDoLead } from "@/lib/fluxo/acoes.servidor";
import { medirSiteComRiscos } from "@/lib/fluxo/consultas-passivas.servidor";
import type { Risco } from "@/lib/fluxo/riscos";
import { carregarRevisao, type RevisaoDoFluxo } from "@/lib/fluxo/revisao.servidor";
import { clienteDoHub } from "@/lib/propostas/banco";
import { criarRepoRelatorios } from "@/lib/propostas/relatorio-publico";
import { lerPacote } from "@/lib/pacotes/repositorio";

/**
 * As ações do quadro `/crm/pacotes`. Finas: organização, pessoa e papel saem da sessão (`contextoDaOrg`), nunca do
 * cliente. São as duas únicas escritas da tela, e NENHUMA envia mensagem nem fala com canal:
 *   - `marcarPacoteEnviado` registra que a PESSOA mandou a mensagem por fora e voltou para dizer (atendente ou acima);
 *   - `refazerPeca` (gestor ou acima): reabre a mensagem da Helena ou reenfileira a direção sem site. Gerar a peça de novo
 *     pelo orquestrador está DESLIGADO desde 27/11 (lib/pacotes/desligado.ts). Gerar nunca envia.
 */

const ROTA = "/crm/pacotes";
type Recusa = { ok: false; erro: string; semPermissao?: true };

function barrado(e: unknown): Recusa {
  if (e instanceof SemPermissao) return { ok: false, semPermissao: true, erro: fraseSemPermissao(e.acao) };
  throw e;
}

function gravou(orgId: string) {
  revalidatePath(ROTA);
  invalidarCache(orgId);
}

/** `textoEnviado` é o que estava na caixa da revisão quando a pessoa marcou: vai para o evento, como registro do que o lead recebeu. */
export async function marcarPacoteEnviado(pacoteId: string, textoEnviado?: string): Promise<{ ok: true } | Recusa> {
  const ctx = await contextoDaOrg();
  try {
    const r = await marcarEnviado(ctx, typeof pacoteId === "string" ? pacoteId : "", typeof textoEnviado === "string" ? textoEnviado : null);
    if (!r.ok) return { ok: false, erro: r.erro, ...(r.motivo === "sem_permissao" ? { semPermissao: true as const } : {}) };
    gravou(ctx.org.id);
    return { ok: true };
  } catch (e) { return barrado(e); }
}

export async function refazerPeca(pacoteId: string, etapa: string): Promise<{ ok: true } | Recusa> {
  const ctx = await contextoDaOrg();
  try {
    exigir(ctx, "pacote.refazer");
    if (typeof pacoteId !== "string" || !ehEtapa(etapa)) return { ok: false, erro: "Peça desconhecida. Atualize o quadro." };
    const deps = depsDoPacote(ctx.supabase);
    // reabre a etapa CERTA: sem site reenfileira a direção; a mensagem da Helena volta para ela (a função é só do servidor:
    // o papel já foi conferido acima); o site segue como sempre
    const pacote = await refazerDoQuadro({
      lerPacote: (org, id) => lerPacote(deps.banco, org, id),
      aguardarSemSite: (org, id) => aguardarDirecaoSemSite(deps.banco, org, id),
      // P0 (27/11): a peça não se gera mais pelo orquestrador (100% IA); só a Prancheta faz proposta, demonstração e site
      refazerEtapa: async () => { throw new PacoteAutomaticoDesligado(); },
      refazerMensagem: async (org, id) => {
        const { data, error } = await clienteDoHub().rpc("hub_piloto_redatora_refazer", { p_org: org, p_pacote: id, p_agora: new Date().toISOString() });
        if (error) throw new Error(error.message);
        return data === true;
      },
    }, ctx.org.id, pacoteId, etapa);
    if (!pacote) return { ok: false, erro: "Pacote não encontrado. Atualize o quadro." };
    gravou(ctx.org.id);
    return { ok: true };
  } catch (e) {
    if (e instanceof PacoteAutomaticoDesligado) return { ok: false, erro: "O pacote automático foi desligado: proposta, demonstração e site agora saem pela Prancheta." };
    if (e instanceof PacoteMensagemJaReaberta) return { ok: false, erro: "A mensagem já foi reaberta: a Helena escreve de novo na próxima rodada. Atualize o quadro." };
    if (e instanceof PacoteJaEnviado) return { ok: false, erro: "Este pacote já foi enviado e não muda mais." };
    if (e instanceof PacoteEmGeracao) return { ok: false, erro: "Este pacote já está sendo gerado. Espere terminar e tente de novo." };
    if (e instanceof PacoteNaoRefazivel) return { ok: false, erro: "Não há o que gerar de novo: esta peça não falhou. Atualize o quadro." };
    return barrado(e);
  }
}

const escopoDoFluxo = (ctx: Awaited<ReturnType<typeof contextoDaOrg>>) => ({ supabase: ctx.supabase as unknown as BancoDoLead, org: { id: ctx.org.id } });

async function revisaoDe(ctx: Awaited<ReturnType<typeof contextoDaOrg>>, pacoteId: string): Promise<{ ok: true; revisao: RevisaoDoFluxo } | Recusa> {
  const revisao = await carregarRevisao(escopoDoFluxo(ctx), pacoteId, { relatorios: criarRepoRelatorios(clienteDoHub()), urlBase: depsDoPacote(ctx.supabase).urlBase ?? "" });
  return revisao ? { ok: true, revisao } : { ok: false, erro: "Pacote não encontrado. Atualize o quadro." };
}

function frase(e: unknown): Recusa {
  const m = e instanceof Error ? e.message : "";
  if (m === "banco do Hub não configurado") return { ok: false, erro: "O banco do Hub ainda não está ligado. Nada foi gravado." };
  if (m.startsWith("sem permissão")) return { ok: false, semPermissao: true, erro: "Seu papel não permite publicar relatório. Peça a um gestor." };
  if (m === "só relatório em rascunho pode ser publicado") return { ok: false, erro: "Este relatório já foi publicado. Atualize o quadro." };
  if (m.startsWith("relatório desatualizado") || m.startsWith("análise do site inválida")) return { ok: false, erro: "O lead mudou desde que o relatório foi gerado. Gere de novo antes de publicar." };
  if (m === "relatório sem achado não se publica") return { ok: false, erro: "Ainda não há achado com fonte para mostrar ao cliente." };
  return { ok: false, erro: "Não deu certo agora. Nada foi alterado." };
}

export async function revisaoDoPacote(pacoteId: string): Promise<{ ok: true; revisao: RevisaoDoFluxo } | Recusa> {
  const ctx = await contextoDaOrg();
  try { return await revisaoDe(ctx, typeof pacoteId === "string" ? pacoteId : ""); } catch (e) { return frase(e); }
}

export async function publicarRelatorioDoPacote(pacoteId: string): Promise<{ ok: true; revisao: RevisaoDoFluxo | null; aviso?: string } | Recusa> {
  const ctx = await contextoDaOrg();
  try {
    exigir(ctx, "pacote.refazer");
    const id = typeof pacoteId === "string" ? pacoteId : "";
    const pacote = await lerPacote(ctx.supabase as never, ctx.org.id, id);
    if (!pacote?.relatorio_id) return { ok: false, erro: "Este pacote ainda não tem relatório. Atualize o quadro." };
    const relatorioId = pacote.relatorio_id;
    return await publicarERelerRevisao(
      async () => { await criarRepoRelatorios(clienteDoHub()).publicarRelatorio(ctx.org.id, relatorioId, ctx.papel); gravou(ctx.org.id); },
      async () => { const r = await revisaoDe(ctx, id); return r.ok ? r.revisao : null; },
    );
  } catch (e) { return e instanceof SemPermissao ? barrado(e) : frase(e); }
}

export async function linkDoWhatsapp(pacoteId: string, texto: string): Promise<{ ok: true; url: string } | Recusa> {
  const ctx = await contextoDaOrg();
  try {
    exigir(ctx, "pacote.enviar");
    return await linkDoWhatsappDoPacote(escopoDoFluxo(ctx), typeof pacoteId === "string" ? pacoteId : "", typeof texto === "string" ? texto : "");
  } catch (e) { return barrado(e); }
}

export async function riscosDoPacote(pacoteId: string): Promise<{ ok: true; riscos: Risco[] } | Recusa> {
  const ctx = await contextoDaOrg();
  try {
    exigir(ctx, "pacote.refazer");
    return await lerRiscos(escopoDoFluxo(ctx), typeof pacoteId === "string" ? pacoteId : "", medirSiteComRiscos);
  } catch (e) { return e instanceof SemPermissao ? barrado(e) : { ok: false, erro: "Não deu para olhar o site agora. Tente de novo." }; }
}
