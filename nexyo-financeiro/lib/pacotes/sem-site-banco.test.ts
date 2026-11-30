// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBancoLocal } from "../../scripts/banco-local.mjs";
import { EXEMPLOS_SEM_SITE, pecasDoExemplo } from "./exemplos-sem-site";
import { aguardarDirecaoSemSite, type BancoDosPacotes } from "./repositorio";
import { bioLimpa } from "./validar-direcao-sem-site.rota";

/**
 * A migração 20270113 contra um Postgres de verdade (PGlite, TODAS as migrações reais): o caminho próprio do pacote sem site
 * (enfileirar, ler, salvar, gatilhos, guarda e grants). O PGlite roda como superusuário; a guarda de service_role é provada
 * com a claim `role` (como o PostgREST a entrega) e os grants pelos privilégios dos papéis.
 */

type Db = Awaited<ReturnType<typeof abrirBancoLocal>>;
const ORG = "a0000000-0000-4000-8000-00000000000a";
const DONO = "a1000000-0000-4000-8000-0000000000a1";
const [TATTOO] = EXEMPLOS_SEM_SITE;
let db: Db;
let serie = 0;

const linhas = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> => (await db.query(sql, params)).rows as T[];

/** Lead FICTÍCIO com telefone e e-mail inventados (para provar que a leitura não os devolve) e o pacote com as peças sem direção. */
async function novoLead(bio: string = TATTOO.lead.bio): Promise<string> {
  serie += 1;
  const [{ id }] = await linhas<{ id: string }>(
    `insert into crm_leads (org_id, user_id, handle, nome, segmento, cidade, uf, instagram, telefone, email, bio)
     values ($1, $2, $3, $4, 'servicos', 'Florianópolis', 'SC', $3, '48999990000', 'contato@estudio-exemplo.test', $5) returning id`,
    [ORG, DONO, `tracovivo.${serie}`, `Traço Vivo ${serie}`, bio]);
  return id;
}
async function pacoteSemSite(status = "gerando", bio?: string): Promise<{ pacote: string; lead: string }> {
  const lead = await novoLead(bio);
  const demo = pecasDoExemplo(TATTOO, false);
  const [{ id: pacote }] = await linhas<{ id: string }>(
    `insert into hub_pacotes (org_id, lead_id, status, demo, etapas) values ($1, $2, $3, $4, $5) returning id`,
    [ORG, lead, status, JSON.stringify(demo), JSON.stringify({ demo: { status: "aguardando", tentativas: 1, motivo: "o lead não tem site" }, site: { status: "aguardando", tentativas: 0 } })]);
  return { pacote, lead };
}
const enfileirar = async (pacote: string) => (await linhas<{ ok: boolean }>("select hub_pacote_sem_site_enfileirar($1, $2) as ok", [ORG, pacote]))[0].ok;
const pedidoDe = async (pacote: string, status: string) => (await linhas<{ id: string }>("select id from hub_fila_agente where fio = $1 and status = $2", [`sem-site:${pacote}`, status]))[0]?.id;
async function assumido(pacote: string): Promise<string> {
  expect(await enfileirar(pacote)).toBe(true);
  const id = await pedidoDe(pacote, "pendente");
  expect(id, "pedido pendente").toBeTruthy();
  await db.query("select hub_agente_assumir($1)", [id]);
  return id;
}
const pacoteLido = async (id: string) => (await linhas<Record<string, unknown>>("select * from hub_pacotes where id = $1", [id]))[0];
const direcao = () => ({ origem: "prancheta", ...TATTOO.direcao });
const salvar = async (pedido: string, estado: string, pecas: unknown, motivo: string | null, tentativas: number) =>
  (await linhas<{ resultado: string }>("select * from hub_pacote_sem_site_salvar($1, $2, $3, $4, $5)", [pedido, estado, pecas === null ? null : JSON.stringify(pecas), motivo, tentativas]))[0].resultado;
async function comClaim<T>(role: string, fn: () => Promise<T>): Promise<T> {
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ role })]);
  try { return await fn(); } finally { await db.query("select set_config('request.jwt.claims', '', false)"); }
}

beforeAll(async () => {
  db = await abrirBancoLocal();
  await db.exec(`
    insert into orgs (id, nome, slug) values ('${ORG}', 'Org A', 'org-a');
    insert into auth.users (id, email) values ('${DONO}', 'dono@a.test');
    insert into org_membros (org_id, user_id, papel) values ('${ORG}', '${DONO}', 'dono');
  `);
}, 120_000);
afterAll(async () => { await db?.close(); });

describe("a migração 20270113", () => {
  it("entra no conjunto e roda duas vezes sem estragar", async () => {
    expect((db as Db & { migracoesAplicadas: string[] }).migracoesAplicadas).toContain("20270113_hub_pacote_sem_site.sql");
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    await db.exec(readFileSync(resolve(__dirname, "../../supabase/migrations/20270113_hub_pacote_sem_site.sql"), "utf8"));
    await db.exec(readFileSync(resolve(__dirname, "../../supabase/migrations/20270120_hub_pacote_sem_site_ajustes.sql"), "utf8")); // a ordem real: a 0120 vem depois da 0113
    await db.exec(readFileSync(resolve(__dirname, "../../supabase/migrations/20270121_hub_pacote_sem_site_separador.sql"), "utf8")); // e a 0121 (bio com separador) depois
    await db.exec(readFileSync(resolve(__dirname, "../../supabase/migrations/20270122_hub_pacote_sem_site_sem_material.sql"), "utf8")); // e a 0122 (sem_material)
    await db.exec(readFileSync(resolve(__dirname, "../../supabase/migrations/20270124_hub_pacote_sem_site_automatico.sql"), "utf8")); // e a 0124 (laço automático)
  });

  it("começa pelo aviso NÃO APLICADA e não toca em função de outra frente", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const sql = readFileSync(resolve(__dirname, "../../supabase/migrations/20270113_hub_pacote_sem_site.sql"), "utf8");
    expect(sql.startsWith("-- NÃO APLICADA")).toBe(true);
    const criadas = [...sql.matchAll(/create or replace function public\.(\w+)/g)].map((m) => m[1]);
    expect(criadas.sort()).toEqual(["hub_agente_pendentes_exceto", "hub_pacote_sem_site_contatos", "hub_pacote_sem_site_enfileirar", "hub_pacote_sem_site_ler", "hub_pacote_sem_site_nao_expira", "hub_pacote_sem_site_pedido_morreu", "hub_pacote_sem_site_salvar", "hub_pacote_sem_site_tentar", "hub_piloto_trocar_no_corpo_0113"]);
    expect(sql).not.toMatch(/create or replace function public\.hub_pacote_(?:prancheta|fechar|etapa)/);
  });
});

describe("enfileirar", () => {
  it("leva o pacote a aguardando_prancheta, marca a etapa e cria UM pedido do papel producao-sites; repetir reaproveita o pendente", async () => {
    const { pacote } = await pacoteSemSite();
    expect(await enfileirar(pacote)).toBe(true);
    const p = await pacoteLido(pacote);
    expect(p.status).toBe("aguardando_prancheta");
    expect((p.etapas as { demo: { tipo: string; status: string } }).demo).toMatchObject({ tipo: "pecas_sem_site", status: "aguardando" });
    const pedidos = await linhas<{ papel: string; status: string; tipo: string }>("select papel, status, contexto->>'tipo' as tipo from hub_fila_agente where fio = $1", [`sem-site:${pacote}`]);
    expect(pedidos).toEqual([{ papel: "producao-sites", status: "pendente", tipo: "pecas_sem_site_do_pacote" }]);
    expect(await enfileirar(pacote)).toBe(true);
    expect(await linhas("select 1 from hub_fila_agente where fio = $1", [`sem-site:${pacote}`])).toHaveLength(1);
  });

  it("pacote que não guarda peças sem site, já enviado ou inexistente: false e nada enfileirado", async () => {
    const lead = await novoLead(); // um pacote não enviado por lead (índice único)
    const [{ id: comum }] = await linhas<{ id: string }>("insert into hub_pacotes (org_id, lead_id, status, demo) values ($1, $2, 'pronto', $3) returning id", [ORG, lead, JSON.stringify({ versao: 1, tipo: "plataforma", empresa: "X" })]);
    expect(await enfileirar(comum)).toBe(false);
    expect(await enfileirar("00000000-0000-4000-8000-000000000999")).toBe(false);
    expect(await linhas("select 1 from hub_fila_agente where fio = $1", [`sem-site:${comum}`])).toHaveLength(0);
    expect((await pacoteLido(comum)).status).toBe("pronto");
  });

  it("pedido em andamento de uma geração anterior é cancelado quando entra o novo", async () => {
    const { pacote } = await pacoteSemSite();
    const antigo = await assumido(pacote);
    // refazer com o pedido antigo ainda em andamento: o pacote volta a aguardar e ganha um pedido novo
    expect(await enfileirar(pacote)).toBe(true);
    expect((await linhas<{ status: string }>("select status from hub_fila_agente where id = $1", [antigo]))[0].status).toBe("cancelada");
    expect(await pedidoDe(pacote, "pendente")).toBeTruthy();
    expect((await pacoteLido(pacote)).status).toBe("aguardando_prancheta");
  });
});

describe("aguardarDirecaoSemSite (o que o orquestrador chama no lugar de fechar `pronto`)", () => {
  const banco: BancoDosPacotes = {
    async rpc(fn, args) {
      const chaves = Object.keys(args);
      try {
        const r = await db.query(`select * from public.${fn}(${chaves.map((k, i) => `${k} => $${i + 1}`).join(", ")})`, chaves.map((k) => args[k]));
        return { data: r.rows as unknown[], error: null };
      } catch (e) { return { data: null, error: { message: (e as Error).message } }; }
    },
  };
  it("pacote sem site: true, aguardando_prancheta e um pedido; nunca `pronto`", async () => {
    const { pacote } = await pacoteSemSite();
    expect(await aguardarDirecaoSemSite(banco, ORG, pacote)).toBe(true);
    expect((await pacoteLido(pacote)).status).toBe("aguardando_prancheta");
    expect(await pedidoDe(pacote, "pendente")).toBeTruthy();
  });
  it("pacote comum ou inexistente: false (o chamador fecha como sempre); erro do banco lança", async () => {
    const lead = await novoLead();
    const [{ id: comum }] = await linhas<{ id: string }>("insert into hub_pacotes (org_id, lead_id, status, demo) values ($1, $2, 'gerando', $3) returning id", [ORG, lead, JSON.stringify({ tipo: "plataforma" })]);
    expect(await aguardarDirecaoSemSite(banco, ORG, comum)).toBe(false);
    expect(await aguardarDirecaoSemSite(banco, ORG, "00000000-0000-4000-8000-000000000999")).toBe(false);
    await expect(aguardarDirecaoSemSite(banco, ORG, "nao-e-uuid")).rejects.toThrow("enfileirar a direção");
  });
});

describe("ler", () => {
  it("devolve nome, segmento, bio, faixa, as peças e a tentativa; nunca telefone nem e-mail", async () => {
    const { pacote } = await pacoteSemSite();
    const pedido = await assumido(pacote);
    const r = await linhas<Record<string, unknown>>("select * from hub_pacote_sem_site_ler($1)", [pedido]);
    expect(r).toHaveLength(1);
    expect(Object.keys(r[0]).sort()).toEqual(["bio", "demo", "faixa", "lead_nome", "pacote_id", "segmento", "tentativa"]);
    expect(r[0]).toMatchObject({ pacote_id: pacote, segmento: "servicos", bio: bioLimpa(TATTOO.lead.bio), faixa: "1 a 10 mil", tentativa: 1 });
    expect((r[0].demo as { tipo: string }).tipo).toBe("pecas_sem_site");
    expect(JSON.stringify(r)).not.toMatch(/48999990000|estudio-exemplo\.test/);
  });

  it("a bio sai LIMPA (sem dígito, @ nem endereço; ¦ no lugar) e é IGUAL à bioLimpa do TS", async () => {
    const amostras = [
      "Fotos de estúdio. WhatsApp: 48 99999 / 0000 | oi@estudio-exemplo.test | https://estudio-exemplo.test/agenda | www.estudio.example | estudio.com.br/ensaio. Aberto desde 2015.",
      "Fale: ４８ ９９９９９ ００００, e-mail oi＠estudio.example, ligue (48) 3333-4444 ou +55 48 9 9999 0000.",
      "  Bio   com   espaços\n e \t quebras. Pilates & Yoga — turmas 24h, 5x por semana.  ",
      "Atendimento em Joinville. Instagram @estudio e site estudio.link",
      "🛡️Direito do Trabalho ⚖️Mestre em Direito | OAB/PR • Curitiba · Sul ... e mais… ¦ já limpo\r\nNova linha — fim ♀️ ✨ 🇧🇷 & SP & RJ",
      "Advogado Diretor Executivo - OAB/SP Presidente - 2019 - ⚖️ Conselheiro OAB-SP ...",
      // 2ª revisão (25/11): o que separava o SQL do TS. Domínio atrás de formato fora da lista, dígito de outra escrita, NEL, espaço
      // ogâmico, marca combinante, letra de outra escrita: tudo tem de sair igual nos dois (e sem o domínio nem o telefone).
      "site\u0600.com loja\u{E0041}.com loja\u180E.com ligue ๐๘๑๒๓ ૦૮૧ ߀߁߂ loja\u0085.com loja\u1680.com abͅcd x.́b Ж ж ab\u{1D173}c ab\uFFF9c R$ © ½ x²",
      "Ação & reação; “aspas” «aspas» (parênteses) [colchetes] {chaves} ¿qué? ¡olá! café_com #hashtag %d *x* ~y~ ’ok‘ İstanbul ǅ straße ﬁm",
    ];
    for (const bio of amostras) {
      expect(bioLimpa(bioLimpa(bio)), bio).toBe(bioLimpa(bio)); // idempotente
      const { pacote } = await pacoteSemSite("gerando", bio);
      const pedido = await assumido(pacote);
      const [{ bio: saida }] = await linhas<{ bio: string }>("select bio from hub_pacote_sem_site_ler($1)", [pedido]);
      expect(saida, bio).toBe(bioLimpa(bio));
      expect(saida, bio).not.toMatch(/\p{Nd}|@|＠|https?:|www\.|\.com|\.example|\.link/u);
      expect(saida, bio).not.toMatch(/[\u0600\u{E0041}\u180E\u0085\u1680\u0345\u0301]/u);
    }
    const { pacote } = await pacoteSemSite("gerando", amostras[0]);
    const pedido = await assumido(pacote);
    const [{ bio }] = await linhas<{ bio: string }>("select bio from hub_pacote_sem_site_ler($1)", [pedido]);
    expect(bio).toContain("Fotos de estúdio.");
    expect(bio).toContain("WhatsApp:");
    expect(bio).not.toMatch(/48|99999|0000/);
    // separador (emoji, |, •, traço solto) vira "|"; pedaço removido (número, reticências) vira "¦"
    const { pacote: p2 } = await pacoteSemSite("gerando", amostras[4]);
    const [{ bio: b2 }] = await linhas<{ bio: string }>("select bio from hub_pacote_sem_site_ler($1)", [await assumido(p2)]);
    expect(b2).toBe("| Direito do Trabalho | Mestre em Direito | OAB/PR | Curitiba | Sul ¦ e mais... ¦ já limpo | Nova linha | fim | & SP & RJ");
  });

  it("só com o pedido em andamento, do tipo certo e o pacote aguardando", async () => {
    const { pacote } = await pacoteSemSite();
    expect(await enfileirar(pacote)).toBe(true);
    const pendente = (await pedidoDe(pacote, "pendente"))!;
    expect(await linhas("select * from hub_pacote_sem_site_ler($1)", [pendente])).toHaveLength(0); // ainda não assumido
    await db.query("select hub_agente_assumir($1)", [pendente]);
    expect(await linhas("select * from hub_pacote_sem_site_ler($1)", [pendente])).toHaveLength(1);
    // um pedido de OUTRO tipo (o do site) não lê peças sem site
    const [{ id: outro }] = await linhas<{ id: string }>(
      "insert into hub_fila_agente (org_id, fio, papel, pergunta, contexto, status) values ($1, 'x', 'producao-sites', 'p', $2, 'em_andamento') returning id",
      [ORG, JSON.stringify({ tipo: "site_do_pacote", pacote_id: pacote })]);
    expect(await linhas("select * from hub_pacote_sem_site_ler($1)", [outro])).toHaveLength(0);
  });
});

describe("salvar", () => {
  it("aprovado: grava as peças COM a direção, o pacote vai a pronto e a etapa guarda tentativas, rodadas e motivo", async () => {
    const { pacote } = await pacoteSemSite();
    const pedido = await assumido(pacote);
    const pecas = { ...pecasDoExemplo(TATTOO, false), direcao: direcao() };
    expect(await salvar(pedido, "aprovado", pecas, "aprovado nas 6 lentes na tentativa 2", 2)).toBe("ok");
    const p = await pacoteLido(pacote);
    expect(p.status).toBe("pronto");
    expect((p.demo as { direcao: { origem: string } }).direcao.origem).toBe("prancheta");
    expect(p.etapas).toMatchObject({ demo: { status: "pronto", tipo: "pecas_sem_site", tentativas: 2, rodadas: 1, motivo: "aprovado nas 6 lentes na tentativa 2" } });
  });

  it("0124 refazer: o pacote VOLTA À FILA sozinho (nunca revisar_humano), o demo NÃO muda, nenhum visual é gravado e o motivo vai ao histórico", async () => {
    const { pacote } = await pacoteSemSite();
    const pedido = await assumido(pacote);
    const antes = (await pacoteLido(pacote)).demo;
    // mesmo que o chamador mande peças com direção, `refazer` as ignora
    expect(await salvar(pedido, "refazer", { ...pecasDoExemplo(TATTOO, false), direcao: direcao() }, "seguranca: 1 imagem(ns)", 3)).toBe("ok");
    const p = await pacoteLido(pacote);
    expect(p.status).toBe("aguardando_prancheta");
    expect(p.demo).toEqual(antes);
    expect(JSON.stringify(p.demo)).not.toContain("direcao");
    expect(p.etapas).toMatchObject({ demo: { status: "aguardando", tipo: "pecas_sem_site", tentativas: 3, rodadas: 1, historico: ["seguranca: 1 imagem(ns)"] } });
    expect(JSON.stringify(p.etapas)).not.toMatch(/"(?:erro|gastas|classe)"/);
    expect((p.erros as string[]).join()).toContain("seguranca: 1 imagem(ns)");
    // o novo ciclo já tem o pedido pendente; a tentativa seguinte já sabe que é a 2ª rodada
    const novo = (await pedidoDe(pacote, "pendente"))!;
    expect(novo).toBeTruthy();
    await db.query("select hub_agente_assumir($1)", [novo]);
    expect((await linhas<{ tentativa: number }>("select tentativa from hub_pacote_sem_site_ler($1)", [novo]))[0].tentativa).toBe(2);
  });

  it("entrada inválida: estado fora da lista, tentativas fora de 1 a 3, aprovado sem peças, sem direção ou com origem padrao", async () => {
    const { pacote } = await pacoteSemSite();
    const pedido = await assumido(pacote);
    const pecas = { ...pecasDoExemplo(TATTOO, false), direcao: direcao() };
    // `tipo` ausente: o NULL da comparação não pode escapar do IF
    expect(await salvar(pedido, "aprovado", { direcao: { origem: "prancheta" } }, "m", 1)).toBe("pedido_invalido");
    expect(await salvar(pedido, "aprovado", { tipo: "outra", direcao: { origem: "prancheta" } }, "m", 1)).toBe("pedido_invalido");
    expect(await salvar(pedido, "aprovado", { tipo: "pecas_sem_site" }, "m", 1)).toBe("pedido_invalido");
    expect(await salvar(pedido, "aprovado", { tipo: "pecas_sem_site", direcao: {} }, "m", 1)).toBe("pedido_invalido");
    for (const [estado, p, t] of [["quase", pecas, 1], ["aprovado", pecas, 0], ["aprovado", pecas, 4], ["aprovado", null, 1], ["aprovado", pecasDoExemplo(TATTOO, false), 1], ["aprovado", { ...pecas, direcao: { origem: "padrao" } }, 1], ["aprovado", [1], 1]] as const) {
      expect(await salvar(pedido, estado, p, "m", t), `${estado} ${t}`).toBe("pedido_invalido");
    }
    expect((await pacoteLido(pacote)).status).toBe("aguardando_prancheta");
    expect(await salvar("00000000-0000-4000-8000-000000000999", "refazer", null, "m", 1)).toBe("pedido_invalido");
  });

  it("pacote que já saiu de aguardando: nao_aguarda; segunda gravação do mesmo pedido não passa", async () => {
    const { pacote } = await pacoteSemSite();
    const pedido = await assumido(pacote);
    await db.query("update hub_pacotes set status = 'revisar_humano' where id = $1", [pacote]);
    expect(await salvar(pedido, "refazer", null, "m", 1)).toBe("nao_aguarda");
    const { pacote: outro } = await pacoteSemSite();
    const p2 = await assumido(outro);
    expect(await salvar(p2, "refazer", null, "m", 1)).toBe("ok");
    expect(await salvar(p2, "refazer", null, "m", 1)).toBe("pedido_invalido"); // 0124: o salvar fechou o pedido (respondida)
  });
});

describe("o pedido e o pacote andam juntos", () => {
  it("pedido pendente não expira com o daemon desligado", async () => {
    const { pacote } = await pacoteSemSite();
    await enfileirar(pacote);
    const id = (await pedidoDe(pacote, "pendente"))!;
    await db.query("update hub_fila_agente set status = 'expirada' where id = $1", [id]);
    expect((await linhas<{ status: string }>("select status from hub_fila_agente where id = $1", [id]))[0].status).toBe("pendente");
    expect((await pacoteLido(pacote)).status).toBe("aguardando_prancheta");
  });

  it("0124: pedido em andamento que morre sem gravar (expirado, respondido) volta à fila com o motivo; cancelado à mão pula o lead", async () => {
    for (const fim of ["expirada", "cancelada", "respondida"]) {
      const { pacote } = await pacoteSemSite();
      const pedido = await assumido(pacote);
      await db.query("select hub_agente_progresso($1, 'laço de IA em andamento')", [pedido]); // com progresso o laço começou
      for (let i = 0; i < 3; i++) await db.query("select * from hub_pacote_sem_site_tentar($1)", [pedido]); // as 3 tentativas já gastas
      await db.query("update hub_fila_agente set status = $2 where id = $1", [pedido, fim]);
      const p = await pacoteLido(pacote);
      expect(p.status, fim).not.toBe("revisar_humano");
      expect(JSON.stringify(p.demo)).not.toContain("direcao");
      if (fim === "cancelada") {
        expect(p.status).toBe("falhou");
        expect(p.etapas).toMatchObject({ demo: { status: "falhou", tipo: "pecas_sem_site", classe: "cancelado" } });
        expect(await pedidoDe(pacote, "pendente")).toBeUndefined();
      } else {
        expect(p.status, fim).toBe("aguardando_prancheta");
        expect(p.etapas, fim).toMatchObject({ demo: { status: "aguardando", tipo: "pecas_sem_site", rodadas: 1 } });
        expect(((p.etapas as { demo: { historico: string[] } }).demo.historico)[0], fim).toMatch(fim === "expirada" ? /3 tentativas/ : /terminou sem gravar/);
        expect(await pedidoDe(pacote, "pendente"), fim).toBeTruthy();
      }
    }
  });

  it("pedido assumido SEM progresso que expira (rota fora do ar, bundle quebrado) volta à fila: o pacote não vai ao humano", async () => {
    const { pacote } = await pacoteSemSite();
    const pedido = await assumido(pacote);
    await db.query("update hub_fila_agente set status = 'expirada' where id = $1", [pedido]);
    expect((await linhas<{ status: string; iniciado_em: unknown }>("select status, iniciado_em from hub_fila_agente where id = $1", [pedido]))[0]).toEqual({ status: "pendente", iniciado_em: null });
    expect((await pacoteLido(pacote)).status).toBe("aguardando_prancheta");
  });

  it("0124: expirações sem NENHUM `tentar` (daemon morre antes de registrar) voltam à fila em ciclos novos e param no teto de 5 ciclos (`esgotado`), nunca giram para sempre", async () => {
    const { pacote } = await pacoteSemSite();
    expect(await enfileirar(pacote)).toBe(true);
    let expiracoes = 0;
    for (let ciclo = 1; ciclo <= 5; ciclo++) {
      for (let i = 1; i <= 3; i++) {
        const pedido = (await pedidoDe(pacote, "pendente"))!;
        expect(pedido, `ciclo ${ciclo}, expiração ${i}`).toBeTruthy();
        await db.query("select hub_agente_assumir($1)", [pedido]);
        await db.query("update hub_fila_agente set status = 'expirada' where id = $1", [pedido]);
        expiracoes += 1;
        const p = await pacoteLido(pacote);
        expect(p.status, `ciclo ${ciclo}, expiração ${i}`).not.toBe("revisar_humano");
        if (ciclo < 5 || i < 3) expect(p.status, `ciclo ${ciclo}, expiração ${i}`).toBe("aguardando_prancheta");
      }
    }
    const p = await pacoteLido(pacote);
    expect(expiracoes).toBe(15);
    expect(p.status).toBe("falhou");
    expect(p.etapas).toMatchObject({ demo: { status: "falhou", classe: "esgotado", rodadas: 5 } });
    expect((p.etapas as { demo: { erro: string; historico: string[] } }).demo.erro).toMatch(/^esgotado: daemon não registrou tentativa/);
    expect((p.etapas as { demo: { historico: string[] } }).demo.historico).toHaveLength(5);
    expect(await pedidoDe(pacote, "pendente")).toBeUndefined();
  });

  it("responder o pedido DEPOIS de gravar não desfaz o resultado", async () => {
    const { pacote } = await pacoteSemSite();
    const pedido = await assumido(pacote);
    expect(await salvar(pedido, "aprovado", { ...pecasDoExemplo(TATTOO, false), direcao: direcao() }, null, 1)).toBe("ok");
    await db.query("update hub_fila_agente set status = 'respondida' where id = $1", [pedido]);
    expect((await pacoteLido(pacote)).status).toBe("pronto");
  });
});

describe("ordem global de travas: PEDIDO e depois PACOTE (a do gatilho de expiração)", () => {
  it("salvar trava o pedido e depois o pacote; enfileirar mexe no pedido (insert/cancelamento) ANTES de travar o pacote", async () => {
    const [{ def: salvarSql }] = await linhas<{ def: string }>("select pg_get_functiondef('hub_pacote_sem_site_salvar(uuid, text, jsonb, text, integer)'::regprocedure) as def");
    const [{ def: filaSql }] = await linhas<{ def: string }>("select pg_get_functiondef('hub_pacote_sem_site_enfileirar(uuid, uuid)'::regprocedure) as def");
    // as tabelas travadas por `for update`, na ordem em que aparecem (cada comando termina em `;`)
    const travadas = (sql: string) => [...sql.matchAll(/from public\.(hub_\w+)[^;]*?for update;/g)].map((m) => m[1]);
    expect(travadas(salvarSql)).toEqual(["hub_fila_agente", "hub_pacotes"]);
    expect(travadas(filaSql)).toEqual(["hub_pacotes"]);
    const pedidoPrimeiro = Math.min(filaSql.indexOf("insert into public.hub_fila_agente"), filaSql.indexOf("update public.hub_fila_agente"));
    expect(pedidoPrimeiro, "enfileirar").toBeGreaterThan(-1);
    expect(pedidoPrimeiro, "o pedido vem antes do `for update` do pacote").toBeLessThan(filaSql.indexOf("for update;"));
  });

  it("reenfileirar cancela o pedido antigo e o salvar dele não grava mais", async () => {
    // O PGlite tem UMA conexão: a concorrência real não se prova aqui (o teste estático acima prova a ORDEM das travas).
    const { pacote } = await pacoteSemSite();
    const antigo = await assumido(pacote);
    expect(await enfileirar(pacote)).toBe(true);
    expect((await linhas<{ status: string }>("select status from hub_fila_agente where id = $1", [antigo]))[0].status).toBe("cancelada");
    expect(await salvar(antigo, "refazer", null, "m", 1)).toBe("pedido_invalido");
    expect((await pacoteLido(pacote)).status).toBe("aguardando_prancheta");
  });

  it("salvar é idempotente: repetir o mesmo pedido já gravado não grava de novo", async () => {
    const { pacote } = await pacoteSemSite();
    const pedido = await assumido(pacote);
    expect(await salvar(pedido, "refazer", null, "primeira", 2)).toBe("ok");
    const depois = (await pacoteLido(pacote)).etapas;
    expect(await salvar(pedido, "refazer", null, "segunda", 3)).toBe("pedido_invalido"); // 0124: o pedido já foi fechado
    expect((await pacoteLido(pacote)).etapas).toEqual(depois);
  });
});

describe("v5: pendentes sem o tipo, enfileirar concorrente e tentativas acumuladas no banco", () => {
  it("hub_agente_pendentes_exceto aplica o filtro ANTES do limite (60 pedidos sem site e 1 de outro tipo)", async () => {
    for (let i = 0; i < 60; i++) await pacoteSemSite().then(({ pacote }) => enfileirar(pacote));
    await db.query("insert into hub_fila_agente (org_id, fio, papel, pergunta, contexto) values ($1, 'outro-fio', 'geral', 'oi', '{}')", [ORG]);
    const com = await linhas<{ fio: string }>("select fio from hub_agente_pendentes(5)");
    const sem = await linhas<{ fio: string }>("select fio from hub_agente_pendentes_exceto(5, array['pecas_sem_site_do_pacote'])");
    expect(com.every((l) => l.fio.startsWith("sem-site:")) || com.length > 0).toBe(true);
    expect(sem.map((l) => l.fio)).toContain("outro-fio");
    expect(sem.some((l) => l.fio.startsWith("sem-site:"))).toBe(false);
    expect((await linhas("select 1 from hub_agente_pendentes_exceto(5, array[]::text[])")).length).toBe(5);
    await db.query("update hub_fila_agente set status = 'cancelada' where fio = 'outro-fio'");
  });

  it("enfileirar serializa por pacote: pg_advisory_xact_lock no início e a checagem do pendente DEPOIS dele; duas chamadas seguidas, 1 pedido", async () => {
    const [{ def }] = await linhas<{ def: string }>("select pg_get_functiondef('hub_pacote_sem_site_enfileirar(uuid, uuid)'::regprocedure) as def");
    const lock = def.indexOf("pg_advisory_xact_lock");
    expect(lock).toBeGreaterThan(-1);
    expect(lock).toBeLessThan(def.indexOf("not exists (select 1 from public.hub_fila_agente"));
    const { pacote } = await pacoteSemSite();
    expect(await enfileirar(pacote)).toBe(true);
    expect(await enfileirar(pacote)).toBe(true);
    expect(await linhas("select 1 from hub_fila_agente where fio = $1 and status = 'pendente'", [`sem-site:${pacote}`])).toHaveLength(1);
  });

  it("tentar incrementa ANTES de cada chamada de IA, no pacote; o teto é 3; salvar zera para a próxima rodada", async () => {
    const { pacote } = await pacoteSemSite();
    const pedido = await assumido(pacote);
    const tentar = async () => (await linhas<{ resultado: string; gastas: number }>("select * from hub_pacote_sem_site_tentar($1)", [pedido]))[0];
    expect(await tentar()).toEqual({ resultado: "ok", gastas: 1 });
    expect(await tentar()).toEqual({ resultado: "ok", gastas: 2 });
    expect(await tentar()).toEqual({ resultado: "ok", gastas: 3 });
    expect(await tentar()).toEqual({ resultado: "teto", gastas: 3 });
    expect((await pacoteLido(pacote)).etapas).toMatchObject({ demo: { gastas: 3 } });
    expect(await salvar(pedido, "refazer", null, "m", 3)).toBe("ok");
    expect(JSON.stringify((await pacoteLido(pacote)).etapas)).not.toContain("gastas");
    expect((await linhas("select * from hub_pacote_sem_site_tentar($1)", ["00000000-0000-4000-8000-000000000999"]))[0]).toMatchObject({ resultado: "pedido_invalido" });
  });

  it("0124: queda depois do incremento, 3 vezes: volta à fila nas 2 primeiras e na 3ª abre um CICLO NOVO (gastas zeradas, motivo no histórico), sem 4ª chamada no mesmo ciclo", async () => {
    const { pacote } = await pacoteSemSite();
    expect(await enfileirar(pacote)).toBe(true);
    const idDoPedido = async () => (await pedidoDe(pacote, "pendente"))!;
    let tentativasDeIa = 0;
    for (let rodada = 1; rodada <= 3; rodada++) {
      const pedido = await idDoPedido();
      await db.query("select hub_agente_assumir($1)", [pedido]);
      const t = (await linhas<{ resultado: string; gastas: number }>("select * from hub_pacote_sem_site_tentar($1)", [pedido]))[0];
      expect(t).toEqual({ resultado: "ok", gastas: rodada });
      tentativasDeIa += 1; // a IA seria chamada aqui; o processo cai antes de salvar
      await db.query("update hub_fila_agente set status = 'expirada' where id = $1", [pedido]); // orfão expirado
      const p = await pacoteLido(pacote);
      if (rodada < 3) {
        expect(p.status, `rodada ${rodada}`).toBe("aguardando_prancheta");
        expect((await linhas<{ status: string }>("select status from hub_fila_agente where id = $1", [pedido]))[0].status).toBe("pendente");
      } else {
        expect(p.status).toBe("aguardando_prancheta");
        expect((p.erros as string[]).join()).toMatch(/3 tentativas/);
        expect(p.etapas).toMatchObject({ demo: { status: "aguardando", rodadas: 1 } });
        expect(JSON.stringify(p.etapas)).not.toContain("gastas");
        expect((p.etapas as { demo: { historico: string[] } }).demo.historico[0]).toMatch(/3 tentativas/);
      }
    }
    expect(tentativasDeIa).toBe(3);
    const novo = (await pedidoDe(pacote, "pendente"))!; // o ciclo novo: outro pedido, as 3 tentativas de novo
    await db.query("select hub_agente_assumir($1)", [novo]);
    expect((await linhas("select * from hub_pacote_sem_site_tentar($1)", [novo]))[0]).toMatchObject({ resultado: "ok", gastas: 1 });
  });
});

describe("V6/D: painel ao vivo e refazer do quadro", () => {
  it("hub_piloto_ao_vivo expõe pecas.mensagem e pecas.demo_tipo (só estado e tipo)", async () => {
    const [{ def }] = await linhas<{ def: string }>("select pg_get_functiondef('hub_piloto_ao_vivo(uuid, timestamptz, integer, timestamptz)'::regprocedure) as def");
    expect(def).toContain("'demo_tipo', pk.etapas->'demo'->>'tipo'");
    expect(def).toContain("'mensagem', pk.etapas->'mensagem'->>'status'");
  });
  it("0122: a classe do erro da etapa demo (sem_material) é código, nunca texto, e o ao vivo a expõe", async () => {
    const [{ def }] = await linhas<{ def: string }>("select pg_get_functiondef('hub_piloto_ao_vivo(uuid, timestamptz, integer, timestamptz)'::regprocedure) as def");
    expect(def).toContain("'demo_classe', public.hub_pacote_sem_site_classe(pk.etapas)");
    expect(def.match(/'demo_classe'/g)).toHaveLength(1);
    const classe = async (etapas: unknown) => (await linhas<{ c: string | null }>("select public.hub_pacote_sem_site_classe($1::jsonb) as c", [JSON.stringify(etapas)]))[0].c;
    const demo = (erro: string, status = "falhou") => ({ demo: { tipo: "pecas_sem_site", status, erro } });
    expect(await classe(demo("material insuficiente: a bio tem 1 frase citável (30 caracteres); a régua pede…"))).toBe("sem_material");
    expect(await classe(demo("magra: a bio (snippet da busca) não tem frases citáveis…"))).toBe("sem_material");
    expect(await classe(demo("a bio não tem frase citável: sem apresentação nem bloco…"))).toBe("sem_material");
    expect(await classe(demo("layout: a hierarquia…"))).toBeNull();
    expect(await classe(demo("material insuficiente: …", "pronto"))).toBeNull();
    expect(await classe({ demo: { tipo: "outra", status: "falhou", erro: "material insuficiente" } })).toBeNull();
    expect(await classe(null)).toBeNull();
    const [{ ok }] = await linhas<{ ok: boolean }>("select not has_function_privilege('anon', 'public.hub_pacote_sem_site_classe(jsonb)', 'execute') as ok");
    expect(ok).toBe(true);
  });
  it("0124: o daemon, abaixo da régua (perfil já lido), salva `refazer` e o lead é PULADO: falhou com a classe sem_material, sem pedido novo", async () => {
    const { pacote } = await pacoteSemSite();
    const pedido = await assumido(pacote);
    expect(await salvar(pedido, "refazer", null, "material insuficiente: a bio tem 0 frases citáveis (0 caracteres); a régua pede a apresentação e mais 3 frases, com 200 caracteres no total", 1)).toBe("ok");
    const p = await pacoteLido(pacote);
    expect(p.status).toBe("falhou");
    expect(p.etapas).toMatchObject({ demo: { status: "falhou", classe: "sem_material" } });
    expect(await pedidoDe(pacote, "pendente")).toBeUndefined();
    expect((await linhas<{ c: string }>("select public.hub_pacote_sem_site_classe(etapas) as c from hub_pacotes where id = $1", [pacote]))[0].c).toBe("sem_material");
  });
  it("refazer do quadro (enfileirar de novo) depois de `refazer`: zera gastas e reaberturas e deixa a etapa de novo pronta", async () => {
    const { pacote } = await pacoteSemSite();
    const pedido = await assumido(pacote);
    for (let i = 0; i < 3; i++) await db.query("select * from hub_pacote_sem_site_tentar($1)", [pedido]);
    expect(await salvar(pedido, "refazer", null, "motivo real", 3)).toBe("ok");
    expect((await pacoteLido(pacote)).status).toBe("aguardando_prancheta"); // 0124: já voltou à fila sozinho
    expect(await enfileirar(pacote)).toBe(true);
    const p = await pacoteLido(pacote);
    expect(p.status).toBe("aguardando_prancheta");
    expect(JSON.stringify(p.etapas)).not.toContain("gastas");
    expect(p.etapas).toMatchObject({ demo: { status: "aguardando", tipo: "pecas_sem_site" } });
    const novo = (await pedidoDe(pacote, "pendente"))!;
    expect((await linhas<{ r: unknown }>("select contexto->'reaberturas' as r from hub_fila_agente where id = $1", [novo]))[0].r).toBeNull();
    expect((await linhas("select * from hub_pacote_sem_site_tentar($1)", [novo]))).toHaveLength(1);
  });
});

describe("V7: ajustes da 20270120", () => {
  it("enfileirar reaproveitando o pendente zera as reaberturas", async () => {
    const { pacote } = await pacoteSemSite();
    expect(await enfileirar(pacote)).toBe(true);
    const pedido = (await pedidoDe(pacote, "pendente"))!;
    await db.query("select hub_agente_assumir($1)", [pedido]);
    await db.query("update hub_fila_agente set status = 'expirada' where id = $1", [pedido]); // reabre: reaberturas = 1
    expect((await linhas<{ r: string }>("select contexto->>'reaberturas' as r from hub_fila_agente where id = $1", [pedido]))[0].r).toBe("1");
    expect(await enfileirar(pacote)).toBe(true);
    expect(await linhas("select 1 from hub_fila_agente where fio = $1 and status = 'pendente'", [`sem-site:${pacote}`])).toHaveLength(1);
    expect((await linhas<{ r: string | null }>("select contexto->>'reaberturas' as r from hub_fila_agente where id = $1", [pedido]))[0].r).toBeNull();
  });
  it("o motivo da expiração diz quantas tentativas foram gastas; 'nenhuma' só com gastas = 0", async () => {
    const expirar3 = async (tentativas: number) => {
      const { pacote } = await pacoteSemSite();
      expect(await enfileirar(pacote)).toBe(true);
      for (let i = 1; i <= 3; i++) {
        const pedido = (await pedidoDe(pacote, "pendente"))!;
        await db.query("select hub_agente_assumir($1)", [pedido]);
        if (i === 1) for (let k = 0; k < tentativas; k++) await db.query("select * from hub_pacote_sem_site_tentar($1)", [pedido]);
        await db.query("update hub_fila_agente set status = 'expirada' where id = $1", [pedido]);
      }
      return ((await pacoteLido(pacote)).erros as string[]).join();
    };
    expect(await expirar3(1)).toMatch(/1 de 3 tentativas de IA gastas/);
    expect(await expirar3(1)).not.toMatch(/nenhuma/);
    expect(await expirar3(0)).toMatch(/daemon não registrou tentativa.*nenhuma/);
  });
});

describe("V8: pedido_morreu só consulta o pacote na expiração e pela chave primária", () => {
  it("v_gastas não é calculado no declare e a comparação usa ::uuid", async () => {
    const [{ def }] = await linhas<{ def: string }>("select pg_get_functiondef('hub_pacote_sem_site_pedido_morreu()'::regprocedure) as def");
    const declare = def.slice(def.indexOf("declare"), def.indexOf("begin"));
    expect(declare).not.toMatch(/select/i);
    expect(def).toContain("::uuid");
    expect(def.indexOf("v_gastas :=")).toBeGreaterThan(def.indexOf("begin"));
  });
  it("gastas não inteiro em OUTRO pacote não quebra um update de status sem relação", async () => {
    const { pacote } = await pacoteSemSite();
    await db.query("update hub_pacotes set etapas = jsonb_set(etapas, '{demo,gastas}', '\"x\"') where id = $1", [pacote]);
    await db.query("insert into hub_fila_agente (org_id, fio, papel, pergunta, contexto) values ($1, 'outro-v8', 'geral', 'oi', $2)", [ORG, JSON.stringify({ pacote_id: pacote })]);
    await db.query("update hub_fila_agente set status = 'cancelada' where fio = 'outro-v8'");
  });
});

describe("guarda de service_role e grants", () => {
  it("as 3 funções recusam claim de outro papel e aceitam service_role", async () => {
    const { pacote } = await pacoteSemSite();
    const pedido = await assumido(pacote);
    for (const role of ["anon", "authenticated"]) {
      await comClaim(role, async () => {
        await expect(db.query("select hub_pacote_sem_site_ler($1)", [pedido])).rejects.toThrow(/só a service role/);
        await expect(db.query("select hub_pacote_sem_site_salvar($1, 'refazer', null, 'm', 1)", [pedido])).rejects.toThrow(/só a service role/);
        await expect(db.query("select hub_pacote_sem_site_enfileirar($1, $2)", [ORG, pacote])).rejects.toThrow(/só a service role/);
      });
    }
    await comClaim("service_role", async () => {
      expect(await linhas("select * from hub_pacote_sem_site_ler($1)", [pedido])).toHaveLength(1);
    });
  });

  it("só service_role executa: anon, authenticated e public não", async () => {
    const assinaturas = ["hub_pacote_sem_site_tentar(uuid)", "hub_agente_pendentes_exceto(integer, text[])", "hub_pacote_sem_site_enfileirar(uuid, uuid)", "hub_pacote_sem_site_ler(uuid)", "hub_pacote_sem_site_salvar(uuid, text, jsonb, text, integer)"];
    for (const a of assinaturas) {
      const [r] = await linhas<{ anon: boolean; auth: boolean; svc: boolean; pub: boolean }>(
        `select has_function_privilege('anon', '${a}', 'execute') as anon, has_function_privilege('authenticated', '${a}', 'execute') as auth,
                has_function_privilege('service_role', '${a}', 'execute') as svc,
                coalesce((select bool_or(a.grantee = 0) from pg_proc p, aclexplode(p.proacl) a where p.oid = '${a}'::regprocedure), false) as pub`);
      expect(r, a).toEqual({ anon: false, auth: false, svc: true, pub: false });
    }
  });

  it("são security definer com search_path fixo", async () => {
    const r = await linhas<{ proname: string; prosecdef: boolean; cfg: string[] | null }>(
      "select proname, prosecdef, proconfig as cfg from pg_proc where proname in ('hub_pacote_sem_site_enfileirar','hub_pacote_sem_site_ler','hub_pacote_sem_site_salvar') order by proname");
    expect(r).toHaveLength(3);
    for (const f of r) { expect(f.prosecdef, f.proname).toBe(true); expect(f.cfg?.join(), f.proname).toContain("search_path=public"); }
  });
});

describe("0124: o laço automático (dono, 25/11: nenhum lead vai a revisar_humano)", () => {
  const historico = async (pedido: string) => (await linhas<{ h: string[] }>("select hub_pacote_sem_site_historico($1) as h", [pedido]))[0].h;

  it("começa pelo aviso NÃO APLICADA e não cria nem troca função fora do caminho sem site", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const sql = readFileSync(resolve(__dirname, "../../supabase/migrations/20270124_hub_pacote_sem_site_automatico.sql"), "utf8");
    expect(sql.startsWith("-- NÃO APLICADA")).toBe(true);
    const criadas = [...sql.matchAll(/create or replace function public\.(\w+)/g)].map((m) => m[1]);
    expect(criadas.sort()).toEqual(["hub_pacote_sem_site_classe", "hub_pacote_sem_site_historico", "hub_pacote_sem_site_pedido_morreu", "hub_pacote_sem_site_reciclar", "hub_pacote_sem_site_salvar"]);
    expect(sql).not.toMatch(/'revisar_humano'/);
  });

  it("a IA reprovada em todo ciclo: 4 ciclos voltam à fila com o histórico; o 5º pula o lead como `esgotado`, sem pedido novo", async () => {
    const { pacote } = await pacoteSemSite();
    let pedido = await assumido(pacote);
    for (let ciclo = 1; ciclo <= 5; ciclo++) {
      expect(await historico(pedido), `histórico no ciclo ${ciclo}`).toEqual(Array.from({ length: ciclo - 1 }, (_, i) => `revisora: título genérico ${i + 1}`));
      expect((await linhas<{ tentativa: number }>("select tentativa from hub_pacote_sem_site_ler($1)", [pedido]))[0].tentativa).toBe(ciclo);
      expect(await salvar(pedido, "refazer", null, `revisora: título genérico ${ciclo}`, 3)).toBe("ok");
      const p = await pacoteLido(pacote);
      expect(p.status, `ciclo ${ciclo}`).toBe(ciclo < 5 ? "aguardando_prancheta" : "falhou");
      if (ciclo < 5) {
        pedido = (await pedidoDe(pacote, "pendente"))!;
        await db.query("select hub_agente_assumir($1)", [pedido]);
      }
    }
    const p = await pacoteLido(pacote);
    expect(p.etapas).toMatchObject({ demo: { status: "falhou", classe: "esgotado", rodadas: 5, erro: "esgotado: revisora: título genérico 5" } });
    expect((await linhas<{ c: string }>("select public.hub_pacote_sem_site_classe(etapas) as c from hub_pacotes where id = $1", [pacote]))[0].c).toBe("esgotado");
    expect(await pedidoDe(pacote, "pendente")).toBeUndefined();
  });

  it("o histórico guarda só os 5 últimos motivos, cortados em 300 caracteres", async () => {
    const { pacote } = await pacoteSemSite();
    await db.query("update hub_pacotes set etapas = jsonb_set(etapas, '{demo,historico}', $2::jsonb) where id = $1",
      [pacote, JSON.stringify(["m1", "m2", "m3", "m4", "m5"])]);
    const pedido = await assumido(pacote);
    expect(await salvar(pedido, "refazer", null, "x".repeat(400), 1)).toBe("ok");
    const novo = (await pedidoDe(pacote, "pendente"))!;
    await db.query("select hub_agente_assumir($1)", [novo]);
    const h = await historico(novo);
    expect(h.slice(0, 4)).toEqual(["m2", "m3", "m4", "m5"]);
    expect(h[4]).toHaveLength(300);
  });

  it("historico: só com o pedido em andamento do tipo certo; guarda de service_role; nenhum grant a anon", async () => {
    const { pacote } = await pacoteSemSite();
    await enfileirar(pacote);
    const pendente = (await pedidoDe(pacote, "pendente"))!;
    expect(await historico(pendente)).toEqual([]); // pendente ainda não é o laço
    expect(await historico("00000000-0000-4000-8000-000000000999")).toEqual([]);
    await db.query("select hub_agente_assumir($1)", [pendente]);
    await expect(comClaim("authenticated", () => historico(pendente))).rejects.toThrow(/só a service role/);
    expect(await comClaim("service_role", () => historico(pendente))).toEqual([]);
    const [{ ok }] = await linhas<{ ok: boolean }>("select not has_function_privilege('anon', 'public.hub_pacote_sem_site_historico(uuid)', 'execute') and not has_function_privilege('authenticated', 'public.hub_pacote_sem_site_reciclar(uuid, uuid, text, integer)', 'execute') as ok");
    expect(ok).toBe(true);
  });

  it("aprovado depois de ciclos reprovados: pronto, sem classe nem erro", async () => {
    const { pacote } = await pacoteSemSite();
    const p1 = await assumido(pacote);
    expect(await salvar(p1, "refazer", null, "layout fraco", 3)).toBe("ok");
    const p2 = (await pedidoDe(pacote, "pendente"))!;
    await db.query("select hub_agente_assumir($1)", [p2]);
    expect(await salvar(p2, "aprovado", { ...pecasDoExemplo(TATTOO, false), direcao: direcao() }, "aprovado nas 6 lentes", 1)).toBe("ok");
    const p = await pacoteLido(pacote);
    expect(p.status).toBe("pronto");
    expect(p.etapas).toMatchObject({ demo: { status: "pronto", rodadas: 2 } });
    expect(JSON.stringify((p.etapas as { demo: unknown }).demo)).not.toMatch(/"(?:erro|classe)"/);
    expect(await pedidoDe(pacote, "pendente")).toBeUndefined();
  });

  it("a classe do painel aceita esgotado e cancelado gravados, e continua lendo os pacotes antigos pelo motivo", async () => {
    const classe = async (etapas: unknown) => (await linhas<{ c: string | null }>("select public.hub_pacote_sem_site_classe($1::jsonb) as c", [JSON.stringify(etapas)]))[0].c;
    expect(await classe({ demo: { tipo: "pecas_sem_site", status: "falhou", classe: "esgotado", erro: "esgotado: x" } })).toBe("esgotado");
    expect(await classe({ demo: { tipo: "pecas_sem_site", status: "falhou", classe: "cancelado", erro: "cancelado: x" } })).toBe("cancelado");
    expect(await classe({ demo: { tipo: "pecas_sem_site", status: "falhou", classe: "inventada", erro: "layout" } })).toBeNull();
    expect(await classe({ demo: { tipo: "pecas_sem_site", status: "falhou", erro: "magra: x" } })).toBe("sem_material");
  });
});

describe("0124, revisão da Sonnet do 4aa0793b", () => {
  it("M2: o refazer FECHA o pedido velho (respondida, com o motivo); ele não volta à fila nem gasta o ciclo novo", async () => {
    const { pacote } = await pacoteSemSite();
    const velho = await assumido(pacote);
    expect(await salvar(velho, "refazer", null, "layout fraco", 3)).toBe("ok");
    const [f] = await linhas<{ status: string; resposta: string }>("select status, resposta from hub_fila_agente where id = $1", [velho]);
    expect(f.status).toBe("respondida");
    expect(f.resposta).toContain("layout fraco");
    // o daemon caiu antes de responder: tentar expirar o velho não o reabre (já está fechado)
    await db.query("update hub_fila_agente set status = 'expirada' where id = $1 and status = 'em_andamento'", [velho]);
    const vivos = await linhas<{ id: string }>("select id from hub_fila_agente where fio = $1 and status in ('pendente', 'em_andamento')", [`sem-site:${pacote}`]);
    expect(vivos).toHaveLength(1);
    expect(vivos[0].id).not.toBe(velho);
    expect((await linhas("select * from hub_pacote_sem_site_tentar($1)", [velho]))[0]).toMatchObject({ resultado: "pedido_invalido" });
  });

  it("M1: esperar o perfil do Instagram não gasta ciclo; na 3ª espera o lead é pulado como perfil_pendente (só no relatório)", async () => {
    const { pacote } = await pacoteSemSite();
    let pedido = await assumido(pacote);
    for (let espera = 1; espera <= 3; espera++) {
      expect(await salvar(pedido, "refazer", null, "aguardando o perfil do Instagram: material insuficiente: a bio tem 0 frases", 1)).toBe("ok");
      const p = await pacoteLido(pacote);
      if (espera < 3) {
        expect(p.status, `espera ${espera}`).toBe("aguardando_prancheta");
        expect(p.etapas, `espera ${espera}`).toMatchObject({ demo: { esperas_perfil: espera, rodadas: 0 } });
        pedido = (await pedidoDe(pacote, "pendente"))!;
        await db.query("select hub_agente_assumir($1)", [pedido]);
      } else {
        expect(p.status).toBe("falhou");
        expect(p.etapas).toMatchObject({ demo: { status: "falhou", classe: "perfil_pendente" } });
        expect((await linhas<{ c: string }>("select public.hub_pacote_sem_site_classe(etapas) as c from hub_pacotes where id = $1", [pacote]))[0].c).toBe("perfil_pendente");
        expect(await pedidoDe(pacote, "pendente")).toBeUndefined();
      }
    }
  });

  it("M4: no máximo UM pedido pendente sem site por pacote (índice único parcial)", async () => {
    const { pacote } = await pacoteSemSite();
    await enfileirar(pacote);
    await expect(db.query(`insert into hub_fila_agente (org_id, fio, papel, pergunta, contexto) values ($1, $2, 'producao-sites', 'x', $3)`,
      [ORG, `sem-site:${pacote}`, JSON.stringify({ tipo: "pecas_sem_site_do_pacote", pacote_id: pacote })])).rejects.toThrow(/duplicate key|unique/i);
  });
});
