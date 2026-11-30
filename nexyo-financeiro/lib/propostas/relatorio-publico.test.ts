import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBancoLocal } from "@/scripts/banco-local.mjs";
import type { RelatorioPublicoDoc } from "@/lib/hub/tipos";
import { analisar, type Medidas } from "@/lib/fluxo/analise-site";
import { criarRepoRelatorios, montarRelatorioPublico, relatorioServivel } from "./relatorio-publico";
import { clienteSobPglite } from "@/lib/crm/supabase-pglite-teste";
import type { ClienteHub } from "./cliente";

const ORG_A = "a0000000-0000-4000-8000-00000000000a";
const ORG_B = "b0000000-0000-4000-8000-00000000000b";
const U_A = "a1000000-0000-4000-8000-0000000000a1";
const U_AT = "a5000000-0000-4000-8000-0000000000a5";
const U_B = "b1000000-0000-4000-8000-0000000000b1";
const LEAD_CHEIO = "a3000000-0000-4000-8000-0000000000c1";
const LEAD_SEM_PROPOSTA = "a3000000-0000-4000-8000-0000000000c2";
const LEAD_RASCUNHO = "a3000000-0000-4000-8000-0000000000c3";
const LEAD_VAZIO = "a3000000-0000-4000-8000-0000000000c4";
const LEAD_B = "b3000000-0000-4000-8000-0000000000b3";

const TOKEN_PROPOSTA = "P".repeat(32);

const necessidade = (titulo: string, evidencia: string, fonte: string, extra: Record<string, unknown> = {}) => ({
  tipo: "site_falha", titulo, evidencia, fonte, gravidade: 2, ...extra,
});

/** Lead "cheio": score, tier, observação, abordagem, contato e eventos — nada disso pode chegar ao público. */
const SINAIS_CHEIO = {
  necessidades: [
    necessidade("Site lento no celular", "LCP de 6,2 s no celular", "https://pagespeed.web.dev/acme", { gravidade: 3, medido_em: "2026-11-18T14:03:00Z" }),
    necessidade("Certificado vencido", "SSL expirou antes da medição", "https://acme.test"),
    necessidade("Formulário não envia", "Botão sem ação", ""),
    necessidade("Atendimento só por telefone", "Ligue (47) 99999-1234 para orçamento", "https://acme.test/contato"),
    necessidade("Chat que não responde", "Botão de conversa leva a um número", "https://wa.me/5547999991234"),
    necessidade("Contato por e-mail", "escreva para dono@acme.test", "https://acme.test"),
  ],
  score_interno: 87,
};

let db: any;
let repo: ReturnType<typeof criarRepoRelatorios>;

async function como<T>(u: string, fn: () => Promise<T>): Promise<T> {
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: u, role: "authenticated" })]);
  await db.exec("set role authenticated");
  try { return await fn(); }
  finally { await db.exec("reset role"); await db.exec("select set_config('request.jwt.claims', '', false)"); }
}
const falha = async (sql: string, params: unknown[] = []) => {
  try { await db.query(sql, params); return null; } catch (e) { return (e as Error).message; }
};
const linha = async (id: string) => (await db.query("select status, token, doc from crm_relatorios where id = $1", [id])).rows[0];
const comoAnon = async (token: string) => {
  await db.exec("set role anon");
  try { return (await db.query("select public.hub_relatorio_publico($1) as r", [token])).rows[0].r; }
  finally { await db.exec("reset role"); }
};

beforeAll(async () => {
  db = await abrirBancoLocal();
  await db.exec(`
    insert into orgs (id, nome, slug) values ('${ORG_A}', 'Org A', 'org-a'), ('${ORG_B}', 'Org B', 'org-b');
    insert into auth.users (id, email) values ('${U_A}', 'a@a.test'), ('${U_AT}', 'at@a.test'), ('${U_B}', 'b@b.test');
    insert into org_membros (org_id, user_id, papel) values ('${ORG_A}', '${U_A}', 'dono'), ('${ORG_A}', '${U_AT}', 'atendente'), ('${ORG_B}', '${U_B}', 'dono');
    insert into crm_leads (id, user_id, org_id, handle, nome, segmento, score, tier, observacao, abordagem, telefone, email, sinais) values
      ('${LEAD_CHEIO}', '${U_A}', '${ORG_A}', 'acme', 'Acme Marcenaria', 'servicos', 87, 'hot', 'NOTA-INTERNA-SIGILOSA', 'ABORDAGEM-INTERNA',
       '(47) 98888-7777', 'contato@acme.test', '${JSON.stringify(SINAIS_CHEIO)}'),
      ('${LEAD_SEM_PROPOSTA}', '${U_A}', '${ORG_A}', 'semp', 'Sem Proposta', 'servicos', 10, 'cold', '', '', null, null,
       '${JSON.stringify({ necessidades: [necessidade("Site fora do ar", "HTTP 503", "https://semp.test")] })}'),
      ('${LEAD_RASCUNHO}', '${U_A}', '${ORG_A}', 'rasc', 'Com Rascunho', 'servicos', 10, 'cold', '', '', null, null,
       '${JSON.stringify({ necessidades: [necessidade("Site fora do ar", "HTTP 503", "https://rasc.test")] })}'),
      ('${LEAD_VAZIO}', '${U_A}', '${ORG_A}', 'vazio', 'Fone 47 99999-0000', 'servicos', 0, 'cold', '', '', null, null, '{}'),
      ('${LEAD_B}', '${U_B}', '${ORG_B}', 'lead-b', 'Lead B', 'servicos', 0, 'cold', '', '', null, null, '{}');
    insert into crm_events (user_id, org_id, lead_id, tipo, texto) values
      ('${U_A}', '${ORG_A}', '${LEAD_CHEIO}', 'nota', 'EVENTO-HISTORICO-SIGILOSO'),
      ('${U_A}', '${ORG_A}', '${LEAD_CHEIO}', 'etapa', 'Proposta');
    insert into crm_propostas (org_id, lead_id, versao, status, doc, token, publicada_em) values
      ('${ORG_A}', '${LEAD_CHEIO}', 1, 'publicada', '{}', '${TOKEN_PROPOSTA}', now()),
      ('${ORG_A}', '${LEAD_CHEIO}', 2, 'rascunho', '{}', null, null),
      ('${ORG_A}', '${LEAD_RASCUNHO}', 1, 'rascunho', '{}', null, null);
  `);
  repo = criarRepoRelatorios(clienteSobPglite(db) as unknown as ClienteHub);
}, 60_000);

afterAll(async () => { await db?.close(); });

describe("relatorio-publico-sem-historico", () => {
  it("o snapshot não leva eventos, histórico, score, tier, notas nem abordagem, mesmo com o lead cheio deles", async () => {
    const { id } = await repo.gerarRelatorio(ORG_A, LEAD_CHEIO, "maria");
    const { doc } = await linha(id);
    const texto = JSON.stringify(doc);
    for (const proibido of ["EVENTO-HISTORICO-SIGILOSO", "NOTA-INTERNA-SIGILOSA", "ABORDAGEM-INTERNA", "hot", "87", "score", "tier", "historico", "eventos", "Proposta\""]) {
      expect(texto).not.toContain(proibido);
    }
    expect(Object.keys(doc).sort()).toEqual(["achados", "empresa", "propostaToken", "resumo", "versao"]);
    expect(doc.empresa).toBe("Acme Marcenaria");
  });

  it("achado com data observada leva a data; sem data, não inventa uma", async () => {
    const { id } = await repo.gerarRelatorio(ORG_A, LEAD_CHEIO, "maria");
    const doc = (await linha(id)).doc as RelatorioPublicoDoc;
    expect(doc.achados[0]).toEqual({ titulo: "Site lento no celular", evidencia: "LCP de 6,2 s no celular", fonte: "https://pagespeed.web.dev/acme", medidoEm: "2026-11-18" });
    expect(doc.achados[1]).toEqual({ titulo: "Certificado vencido", evidencia: "SSL expirou antes da medição", fonte: "https://acme.test" });
  });

  it("resumo só conta e nomeia os achados, em até 3 linhas", async () => {
    const { id } = await repo.gerarRelatorio(ORG_A, LEAD_CHEIO, "maria");
    const doc = (await linha(id)).doc as RelatorioPublicoDoc;
    expect(doc.resumo).toContain("2 achados");
    expect(doc.resumo).toContain("Site lento no celular");
    expect(doc.resumo).toContain("Certificado vencido");
    expect(doc.resumo.split("\n").length).toBeLessThanOrEqual(3);
  });

  it("sem número medido com fonte não há seção de custo (nada estimado)", async () => {
    const { id } = await repo.gerarRelatorio(ORG_A, LEAD_CHEIO, "maria");
    expect((await linha(id)).doc).not.toHaveProperty("custo");
  });
});

describe("relatorio-publico-sem-contato", () => {
  it("telefone e e-mail do lead e em evidência, título ou FONTE não aparecem: o item inteiro sai", async () => {
    const { id } = await repo.gerarRelatorio(ORG_A, LEAD_CHEIO, "maria");
    const doc = (await linha(id)).doc as RelatorioPublicoDoc;
    const texto = JSON.stringify(doc);
    for (const proibido of ["98888", "contato@acme.test", "99999", "wa.me", "dono@acme.test", "Atendimento só por telefone", "Chat que não responde", "Contato por e-mail"]) {
      expect(texto).not.toContain(proibido);
    }
    expect(doc.achados.map((a) => a.titulo)).toEqual(["Site lento no celular", "Certificado vencido"]);
  });

  it("achado sem fonte não entra", async () => {
    const { id } = await repo.gerarRelatorio(ORG_A, LEAD_CHEIO, "maria");
    expect(JSON.stringify((await linha(id)).doc)).not.toContain("Formulário não envia");
  });

  it("nome do lead com telefone vira \"Lead\"", async () => {
    const { id } = await repo.gerarRelatorio(ORG_A, LEAD_VAZIO, "maria");
    const doc = (await linha(id)).doc as RelatorioPublicoDoc;
    expect(doc.empresa).toBe("Lead");
    expect(JSON.stringify(doc)).not.toContain("99999");
  });
});

describe("próximo passo: link da proposta só se publicada", () => {
  it("lead com proposta publicada (e rascunho mais novo) leva o token da publicada", async () => {
    const { id } = await repo.gerarRelatorio(ORG_A, LEAD_CHEIO, "maria");
    expect((await linha(id)).doc.propostaToken).toBe(TOKEN_PROPOSTA);
  });

  it("lead só com proposta em rascunho, ou sem proposta, não leva link", async () => {
    for (const lead of [LEAD_RASCUNHO, LEAD_SEM_PROPOSTA]) {
      const { id } = await repo.gerarRelatorio(ORG_A, lead, "maria");
      expect((await linha(id)).doc).not.toHaveProperty("propostaToken");
    }
  });
});

describe("relatorio-publico-isolado-por-org", () => {
  it("org B não gera, não publica nem lista relatório sobre lead da org A", async () => {
    await expect(repo.gerarRelatorio(ORG_B, LEAD_CHEIO, "intruso")).rejects.toThrow("lead não encontrado");
    const { id } = await repo.gerarRelatorio(ORG_A, LEAD_SEM_PROPOSTA, "maria");
    await expect(repo.publicarRelatorio(ORG_B, id, "dono")).rejects.toThrow("relatório não encontrado");
    expect(await repo.listar(ORG_B)).toEqual([]);
    expect(await repo.porLead(ORG_B, LEAD_SEM_PROPOSTA)).toBeNull();
    expect((await linha(id)).status).toBe("rascunho");
    expect((await repo.listar(ORG_A)).some((r) => r.id === id)).toBe(true);
  });

  it("gerar de novo atualiza o rascunho em vez de abrir outra versão", async () => {
    const a = await repo.gerarRelatorio(ORG_A, LEAD_RASCUNHO, "maria");
    const b = await repo.gerarRelatorio(ORG_A, LEAD_RASCUNHO, "maria");
    expect(b).toEqual(a);
  });

  it("publicar: só papel que publica proposta, só rascunho; a função pública não devolve rascunho", async () => {
    const { id } = await repo.gerarRelatorio(ORG_A, LEAD_SEM_PROPOSTA, "maria");
    await expect(repo.publicarRelatorio(ORG_A, id, "atendente")).rejects.toThrow(/sem permissão/);
    expect(await comoAnon("x".repeat(32))).toBeNull();

    const { token } = await repo.publicarRelatorio(ORG_A, id, "gestor");
    expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    const publico = await comoAnon(token);
    expect(Object.keys(publico).sort()).toEqual(["doc", "publicado_em"]);
    expect(publico.doc.empresa).toBe("Sem Proposta");
    expect((await repo.publicoPorToken(token))?.doc.empresa).toBe("Sem Proposta");
    await expect(repo.publicarRelatorio(ORG_A, id, "gestor")).rejects.toThrow(/só relatório em rascunho/);

    // Depois de publicado, gerar abre uma versão nova (rascunho) e o link publicado continua o mesmo.
    const novo = await repo.gerarRelatorio(ORG_A, LEAD_SEM_PROPOSTA, "maria");
    expect(novo.id).not.toBe(id);
    expect(novo.versao).toBe(2);
    expect(await comoAnon(token)).not.toBeNull();
  });

  it("documento adulterado no rascunho (achado inventado) não se publica", async () => {
    const { id } = await repo.gerarRelatorio(ORG_A, LEAD_RASCUNHO, "maria");
    const doc = (await linha(id)).doc as RelatorioPublicoDoc;
    const inventado = { ...doc, achados: [...doc.achados, { titulo: "Inventado", evidencia: "nada", fonte: "https://x.test" }] };
    await como(U_AT, () => db.query("update crm_relatorios set doc = $2::jsonb where id = $1", [id, JSON.stringify(inventado)]));
    await expect(repo.publicarRelatorio(ORG_A, id, "gestor")).rejects.toThrow(/desatualizado/);
    expect((await linha(id)).status).toBe("rascunho");
  });

  it("resumo escrito pela Prancheta (20270116) publica; se alguém mexer no rascunho depois, não publica", async () => {
    const LEAD = "a3000000-0000-4000-8000-0000000000c5";
    await db.query(`insert into crm_leads (id, user_id, org_id, handle, nome, segmento, score, tier, observacao, abordagem, sinais)
      values ($1, $2, $3, 'escr', 'Escrita Ltda', 'servicos', 10, 'cold', '', '', $4)`,
      [LEAD, U_A, ORG_A, JSON.stringify({ necessidades: [necessidade("Site fora do ar", "HTTP 503", "https://escr.test")] })]);
    const prancheta = async (relatorioId: string, resumo: string) => {
      // o que hub_pacote_prancheta_salvar faz numa transação: o resumo no rascunho e o `escrito_em` no pacote, com o mesmo now()
      await db.exec("begin");
      await db.query("update crm_relatorios set doc = doc || jsonb_build_object('resumo', $2::text) where id = $1", [relatorioId, resumo]);
      await db.query(`insert into hub_pacotes (org_id, lead_id, status, relatorio_id, etapas)
        values ($1, $2, 'pronto', $3, jsonb_build_object('relatorio', jsonb_build_object('status', 'pronto', 'escrito_em', now())))`, [ORG_A, LEAD, relatorioId]);
      await db.exec("commit");
    };
    const um = await repo.gerarRelatorio(ORG_A, LEAD, "maria");
    await prancheta(um.id, "A página da Escrita saiu do ar quando medimos, e quem procura não acha.");
    const { token } = await repo.publicarRelatorio(ORG_A, um.id, "gestor");
    expect((await repo.publicoPorToken(token))?.doc.resumo).toBe("A página da Escrita saiu do ar quando medimos, e quem procura não acha.");

    const dois = await repo.gerarRelatorio(ORG_A, LEAD, "maria");
    await db.query("delete from hub_pacotes where lead_id = $1", [LEAD]);
    await prancheta(dois.id, "Resumo escrito.");
    await new Promise((r) => setTimeout(r, 10)); // a troca tem que cair DEPOIS do escrito_em: no mesmo milissegundo o teste oscilava
    await como(U_AT, () => db.query("update crm_relatorios set doc = doc || '{\"resumo\": \"Resumo trocado depois.\"}'::jsonb where id = $1", [dois.id]));
    await expect(repo.publicarRelatorio(ORG_A, dois.id, "gestor")).rejects.toThrow(/desatualizado/);
    // o resumo com dado pessoal não sai nem escrito pela Prancheta
    const tres = await repo.gerarRelatorio(ORG_A, LEAD_RASCUNHO, "maria");
    await db.query("update hub_pacotes set relatorio_id = $1 where lead_id = $2", [tres.id, LEAD]);
    await db.exec("begin");
    await db.query("update crm_relatorios set doc = doc || '{\"resumo\": \"Ligue (47) 99999-1234.\"}'::jsonb where id = $1", [tres.id]);
    await db.query("update hub_pacotes set etapas = jsonb_build_object('relatorio', jsonb_build_object('escrito_em', now())) where relatorio_id = $1", [tres.id]);
    await db.exec("commit");
    await expect(repo.publicarRelatorio(ORG_A, tres.id, "gestor")).rejects.toThrow(/desatualizado/);
  });

  it("relatório sem achado não se publica", async () => {
    const { id } = await repo.gerarRelatorio(ORG_A, LEAD_VAZIO, "maria");
    await expect(repo.publicarRelatorio(ORG_A, id, "gestor")).rejects.toThrow(/sem achado/);
  });

  it("sessão authenticated não publica, não escolhe token e não mexe no publicado por SQL direto (trigger)", async () => {
    const { id } = await repo.gerarRelatorio(ORG_A, LEAD_RASCUNHO, "maria");
    const e1 = await como(U_A, () => falha("update crm_relatorios set status = 'publicado', token = $2, publicado_em = now() where id = $1", [id, "z".repeat(32)]));
    expect(e1).toMatch(/servidor/);
    const e2 = await como(U_A, () => falha(
      "insert into crm_relatorios (org_id, lead_id, versao, status, doc, token) values ($1, $2, 99, 'publicado', '{}', $3)",
      [ORG_A, LEAD_RASCUNHO, "y".repeat(32)],
    ));
    expect(e2).toMatch(/servidor/);
    expect((await linha(id)).status).toBe("rascunho");

    const { id: pubId } = await repo.gerarRelatorio(ORG_A, LEAD_CHEIO, "maria");
    await repo.publicarRelatorio(ORG_A, pubId, "dono");
    const e3 = await como(U_A, () => falha("update crm_relatorios set doc = '{}'::jsonb where id = $1", [pubId]));
    expect(e3).toMatch(/travado/);
    const e4 = await como(U_A, () => falha("delete from crm_relatorios where id = $1", [pubId]));
    expect(e4).toMatch(/travado/);
    // org B não enxerga nem altera a linha da org A (RLS)
    const deB = await como(U_B, async () => (await db.query("select count(*)::int as n from crm_relatorios")).rows[0].n);
    expect(deB).toBe(0);
  });

  it("anon não lê a tabela", async () => {
    await db.exec("set role anon");
    try { expect(await falha("select * from crm_relatorios")).toMatch(/permission denied/); }
    finally { await db.exec("reset role"); }
  });
});

const MEDIDAS: Medidas = {
  https: true, viewport: false, ttfb_ms: 100, compressao: true, titulo: "Loja", scripts_bloqueantes: 0, kb_rede: 20,
  cache_control: true, meta_description: true, og_image: true, imagens_sem_dimensao: 0, formulario: true, whatsapp: true,
};
const analiseDeTeste = () => analisar(MEDIDAS, "https://loja.com.br/", "2026-11-22T10:00:00.000Z");
const analiseSemItem = () => analisar({ ...MEDIDAS, viewport: true }, "https://loja.com.br/", "2026-11-22T10:00:00.000Z");
const comFato = (fato: string) => {
  const a = analiseDeTeste();
  return { ...a, eixos: a.eixos.map((e) => (e.itens.length ? { ...e, itens: [{ ...e.itens[0], fato }] } : e)) };
};
const gravarDoc = (id: string, doc: unknown) => como(U_AT, () => db.query("update crm_relatorios set doc = $2::jsonb where id = $1", [id, JSON.stringify(doc)]));

describe("relatorio com a análise do site", () => {
  const lead = { nome: "Loja", sinais: {} };

  it("a montagem inclui a análise; sem ela o doc é o de sempre", () => {
    expect(montarRelatorioPublico(lead, null, analiseDeTeste()).analise).toEqual(analiseDeTeste());
    expect("analise" in montarRelatorioPublico(lead, null)).toBe(false);
  });

  it("item com telefone na fonte, ou e-mail no fato, é retirado da análise", () => {
    const a = analiseDeTeste();
    const eixos = a.eixos.map((e) => (e.itens.length ? { ...e, itens: [{ ...e.itens[0], fonte: "https://wa.me/5547999991234" }, { ...e.itens[0], chave: "b", fato: "fale com dono@loja.com.br" }] } : e));
    const doc = montarRelatorioPublico(lead, null, { ...a, eixos });
    expect(doc.analise!.eixos.flatMap((e) => e.itens)).toEqual([]);
  });

  it("análise de url com telefone não entra", () => {
    const doc = montarRelatorioPublico(lead, null, { ...analiseDeTeste(), url: "https://wa.me/5547999991234" });
    expect(doc.analise).toBeUndefined();
  });

  it("relatorioServivel recusa análise com e-mail no fato", () => {
    const doc = { ...montarRelatorioPublico(lead, null), analise: comFato("escreva para contato@loja.com.br") };
    expect(relatorioServivel(doc)).toBe(false);
  });

  it("publicar-mantem-a-analise-do-rascunho", async () => {
    const analise = analiseDeTeste();
    const { id } = await repo.gerarRelatorio(ORG_A, LEAD_VAZIO, "maria", analise);
    expect(((await linha(id)).doc as RelatorioPublicoDoc).analise).toEqual(analise);
    const { token } = await repo.publicarRelatorio(ORG_A, id, "gestor");
    expect((await repo.publicoPorToken(token))?.doc.analise).toEqual(analise);
  });

  it("rascunho com análise adulterada (eixo inválido ou e-mail) é recusado", async () => {
    const { id } = await repo.gerarRelatorio(ORG_A, LEAD_RASCUNHO, "maria", analiseDeTeste());
    const doc = (await linha(id)).doc as RelatorioPublicoDoc;
    const a = doc.analise!;
    await gravarDoc(id, { ...doc, analise: { ...a, eixos: [{ eixo: "marketing", itens: [] }, ...a.eixos.slice(1)] } });
    await expect(repo.publicarRelatorio(ORG_A, id, "gestor")).rejects.toThrow(/análise|desatualizado/);
    await gravarDoc(id, { ...doc, analise: comFato("escreva para contato@loja.com.br") });
    await expect(repo.publicarRelatorio(ORG_A, id, "gestor")).rejects.toThrow(/análise|desatualizado/);
    expect((await linha(id)).status).toBe("rascunho");
  });

  it("sem achado e sem item na análise não se publica", async () => {
    const { id } = await repo.gerarRelatorio(ORG_A, LEAD_VAZIO, "maria", analiseSemItem());
    await expect(repo.publicarRelatorio(ORG_A, id, "gestor")).rejects.toThrow(/sem achado/);
  });
});

describe("relatorio-publico-com-so-a-analise", () => {
  it("lead sem necessidades: o resumo conta e nomeia os itens medidos, o mais grave primeiro, em vez de dizer que não há achados", async () => {
    const { analisar } = await import("@/lib/fluxo/analise-site");
    const medidas = {
      https: true, viewport: true, ttfb_ms: 3300, compressao: true, titulo: "X", scripts_bloqueantes: 0, kb_rede: 20,
      cache_control: true, meta_description: true, og_image: false, imagens_sem_dimensao: 0, formulario: true, whatsapp: true,
    };
    const doc = montarRelatorioPublico({ nome: "Escritório Exemplo", sinais: {} }, null, analisar(medidas, "https://www.escritorio-exemplo.adv.br", "2026-11-23T17:30:00Z"));
    expect(doc.achados).toEqual([]);
    expect(doc.resumo).toMatch(/^2 achados com fonte: O site demorou a começar a responder nesta medição; /);
    expect(montarRelatorioPublico({ nome: "Escritório Exemplo", sinais: {} }).resumo).toBe("Ainda não há achados com fonte para apresentar.");
  });
});

describe("relatorio-publico-compatibilidade", () => {
  it("rascunho gravado com o resumo antigo (só achados) e com análise continua publicável", async () => {
    const medidas: Medidas = {
      https: true, viewport: true, ttfb_ms: 3300, compressao: true, titulo: "X", scripts_bloqueantes: 0, kb_rede: 20,
      cache_control: true, meta_description: true, og_image: false, imagens_sem_dimensao: 0, formulario: true, whatsapp: true,
    };
    const analise = analisar(medidas, "https://www.escritorio-exemplo.adv.br", "2026-11-23T17:30:00Z");
    const { id } = await repo.gerarRelatorio(ORG_A, LEAD_CHEIO, "maria", analise);
    const doc = (await linha(id)).doc as RelatorioPublicoDoc;
    // a frase que a versão anterior gravava: conta só os 2 achados
    const antigo = `${doc.achados.length} achados com fonte: ${doc.achados.map((a) => a.titulo).join("; ")}.\nCada um traz a evidência observada e de onde ela veio.`;
    expect(antigo).not.toBe(doc.resumo);
    await db.query("update crm_relatorios set doc = jsonb_set(doc, '{resumo}', to_jsonb($1::text)) where id = $2", [antigo, id]);
    await expect(repo.publicarRelatorio(ORG_A, id, "dono")).resolves.toMatchObject({ token: expect.any(String) });
  });

  it("regerar sem medição nova (botão da ficha) mantém a análise da versão anterior", async () => {
    const analise = analisar({
      https: true, viewport: true, ttfb_ms: 3300, compressao: true, titulo: "X", scripts_bloqueantes: 0, kb_rede: 20,
      cache_control: true, meta_description: true, og_image: true, imagens_sem_dimensao: 0, formulario: true, whatsapp: true,
    }, "https://www.escritorio-exemplo.adv.br", "2026-11-23T17:30:00Z");
    const { id } = await repo.gerarRelatorio(ORG_A, LEAD_CHEIO, "maria", analise);
    const de_novo = await repo.gerarRelatorio(ORG_A, LEAD_CHEIO, "maria");
    expect(de_novo.id).toBe(id);
    expect(((await linha(id)).doc as RelatorioPublicoDoc).analise).toMatchObject({ url: "https://www.escritorio-exemplo.adv.br" });
  });
});
