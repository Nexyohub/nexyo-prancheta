import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { abrirBancoLocal } from "../../../scripts/banco-local.mjs";

/**
 * P0 (27/11, dono: "não segue o caminho da Prancheta"): qualificar em Descobrir NÃO gera pacote. Antes, a ação agendava
 * `dispararPacote` (orquestrador de lib/pacotes, 100% IA) num `after`. Aqui a ação roda de verdade contra o PGlite (as
 * migrações reais); o `after` do Next é capturado e, se alguém agendar algo, roda na hora.
 */
const h = vi.hoisted(() => ({ ctx: null as unknown, depois: [] as (() => unknown)[] }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => { h.depois.push(fn); } }));
vi.mock("@/lib/crm/data", () => ({ invalidarCache: vi.fn() }));
vi.mock("@/lib/crm/org", async (orig) => ({ ...(await orig<typeof import("@/lib/crm/org")>()), contextoDaOrg: async () => h.ctx }));

import { qualificar } from "./actions";

type Db = Awaited<ReturnType<typeof abrirBancoLocal>>;
const ORG = "e0000000-0000-4000-8000-00000000000e";
const DONO = "e1000000-0000-4000-8000-0000000000e1";
let db: Db;

beforeAll(async () => {
  db = await abrirBancoLocal();
  await db.exec(`
    insert into orgs (id, nome, slug) values ('${ORG}', 'Org E', 'org-e');
    insert into auth.users (id, email) values ('${DONO}', 'dono@e.test');
    insert into org_membros (org_id, user_id, papel) values ('${ORG}', '${DONO}', 'dono');
    insert into crm_stages (org_id, user_id, key, nome, ordem, final) values ('${ORG}', '${DONO}', 'novo', 'Novo', 0, false);
  `);
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const k = Object.keys(args);
    try {
      const r = await db.query(`select * from public.${fn}(${k.map((c, i) => `${c} => $${i + 1}`).join(", ")})`, k.map((c) => args[c]));
      return { data: r.rows, error: null };
    } catch (e) { return { data: null, error: { message: (e as Error).message } }; }
  };
  h.ctx = { supabase: { rpc }, org: { id: ORG }, user: { id: DONO, email: "dono@e.test" }, papel: "dono" };
}, 120_000);

afterAll(async () => { await db?.close(); });

describe("Descobrir → qualificar", () => {
  it("qualifica o lead e não agenda nem cria pacote (nenhuma linha em hub_pacotes, nenhuma proposta)", async () => {
    const { rows } = await db.query(
      `insert into crm_leads (org_id, user_id, handle, nome, segmento, cidade, uf, site_url, site_tipo, instagram, telefone, email, bio)
       values ($1, $2, 'marmoraria-e', 'Marmoraria E', 'servicos', 'Joinville', 'SC', 'https://www.marmoraria-e.com.br', 'proprio', 'marmoraria.e', '47999990000', 'contato@marmoraria-e.com.br', 'Bancadas.') returning id`, [ORG, DONO]);
    const lead = (rows[0] as { id: string }).id;
    expect(await qualificar(lead)).toMatchObject({ ok: true });
    const agendados = h.depois.length;
    await Promise.allSettled(h.depois.map((fn) => fn()));
    expect(agendados).toBe(0);
    const n = async (t: string) => ((await db.query(`select count(*)::int as n from ${t} where lead_id = $1`, [lead])).rows[0] as { n: number }).n;
    expect(await n("hub_pacotes")).toBe(0);
    expect(await n("crm_propostas")).toBe(0);
  });
});
