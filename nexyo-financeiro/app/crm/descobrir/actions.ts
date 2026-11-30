"use server";

import { revalidatePath } from "next/cache";
import { ForaDoPlano } from "@/lib/cobranca/limites";
import { invalidarCache } from "@/lib/crm/data";
import { contextoDaOrg } from "@/lib/crm/org";
import { SemPermissao, exigir, fraseSemPermissao } from "@/lib/crm/permissoes";
import type { MotivoDeDescarte } from "@/lib/descobrir/fila";
import {
  cancelarExecucao as cancelar, criarExecucao as criar, descartar as descartarLead, desfazerTriagem as desfazer,
  listarExecucoes as listar, listarParaTriar as listarTriagem, qualificar as qualificarLead,
  type EscopoDaTriagem,
} from "@/lib/descobrir/fila.servidor";
import { exigirDescoberta } from "@/lib/descobrir/servidor";

/**
 * As ações da tela Prospectar (`/crm/descobrir`). Finas de propósito: resolvem a organização e o papel pela sessão
 * (`contextoDaOrg`), chamam `lib/descobrir/fila.servidor.ts` e revalidam. Nenhuma recebe organização, usuário ou
 * papel do cliente. Regra de papel, escopo e validação moram na lib, onde são testadas contra o banco local.
 *
 * Recusa de permissão volta como `{ ok: false, semPermissao: true, erro }` (mesmo formato de `app/crm/actions.ts`),
 * em vez de subir para a tela de erro do Next.
 */

const ROTA = "/crm/descobrir";

function barrado(e: unknown) {
  if (e instanceof SemPermissao) return { ok: false as const, semPermissao: true as const, erro: fraseSemPermissao(e.acao) };
  throw e;
}

function gravou(orgId: string) {
  revalidatePath(ROTA);
  invalidarCache(orgId);
}

/**
 * Pede uma busca: grava `pendente` e a linha aparece na lista na hora. Passa pelo limite mensal do plano
 * (`descobertasMes`), o mesmo da varredura síncrona: a contagem é a da própria tabela, então a fila não vira porta
 * lateral do limite.
 */
export async function criarExecucao(parametros: unknown) {
  const ctx = await contextoDaOrg();
  try {
    exigir(ctx, "contato.editar"); // antes do limite: quem não pode pedir não fica sabendo do saldo do plano
    await exigirDescoberta(ctx);
    const r = await criar(ctx, parametros);
    if (r.ok) gravou(ctx.org.id);
    return r;
  } catch (e) {
    if (e instanceof ForaDoPlano) return { ok: false as const, foraDoPlano: true as const, erro: e.message };
    return barrado(e);
  }
}

export async function cancelarExecucao(id: string) {
  const ctx = await contextoDaOrg();
  try {
    const r = await cancelar(ctx, id);
    if (r.ok) gravou(ctx.org.id);
    return r;
  } catch (e) { return barrado(e); }
}

export async function listarExecucoes() {
  return listar(await contextoDaOrg());
}

export async function listarParaTriar(opcoes: { escopo?: EscopoDaTriagem } = {}) {
  return listarTriagem(await contextoDaOrg(), { escopo: opcoes.escopo === "org" ? "org" : "meus" });
}

export async function qualificar(leadId: string) {
  const ctx = await contextoDaOrg();
  try {
    const r = await qualificarLead(ctx, leadId);
    // P0 (27/11): qualificar não gera mais pacote por IA; proposta e site só pela Prancheta (lib/pacotes/desligado.ts)
    if (r.ok) gravou(ctx.org.id);
    return r;
  } catch (e) { return barrado(e); }
}

export async function descartar(leadId: string, motivo: MotivoDeDescarte | null) {
  const ctx = await contextoDaOrg();
  try {
    const r = await descartarLead(ctx, leadId, motivo ?? null);
    if (r.ok) gravou(ctx.org.id);
    return r;
  } catch (e) { return barrado(e); }
}

export async function desfazerTriagem(leadId: string) {
  const ctx = await contextoDaOrg();
  try {
    const r = await desfazer(ctx, leadId);
    if (r.ok) gravou(ctx.org.id);
    return r;
  } catch (e) { return barrado(e); }
}
