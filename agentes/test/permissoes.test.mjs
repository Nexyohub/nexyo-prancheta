import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { NOMES_FERRAMENTAS } from "../../ferramentas/hub-mcp/src/ferramentas.mjs";

const aqui = (p) => fileURLToPath(new URL(p, import.meta.url));
const perm = JSON.parse(readFileSync(aqui("../permissoes.json"), "utf8"));

test("permissoes-batem-com-mcp: toda ferramenta citada existe no servidor MCP", () => {
  for (const [papel, cfg] of Object.entries(perm.papeis)) {
    for (const f of cfg.ferramentas) assert.ok(NOMES_FERRAMENTAS.includes(f), `${papel} cita ferramenta inexistente: ${f}`);
    assert.equal(new Set(cfg.ferramentas).size, cfg.ferramentas.length, `${papel} repete ferramenta`);
  }
});

test("redator-nao-tem-whatsapp: o redator não rascunha nem fala em canal", () => {
  const f = perm.papeis.redator.ferramentas;
  assert.ok(!f.some((n) => /whatsapp|email|conversa/.test(n)), `redator tem ferramenta de canal: ${f}`);
  assert.ok(f.includes("proposta_rascunhar"));
});

test("atendente-nao-tem-proposta: o atendente não grava proposta nem pede descoberta", () => {
  const f = perm.papeis.atendente.ferramentas;
  assert.ok(!f.includes("proposta_rascunhar"));
  assert.ok(!f.includes("descoberta_pedir"));
});

test("todo papel termina o pedido (fila_responder) e tem prompt em agentes/<papel>.md", () => {
  for (const [papel, cfg] of Object.entries(perm.papeis)) {
    assert.ok(cfg.ferramentas.includes("fila_responder"), `${papel} sem fila_responder`);
    assert.ok(existsSync(aqui(`../${papel}.md`)), `falta agentes/${papel}.md`);
  }
  assert.ok(existsSync(aqui("../_base.md")));
});

test("modelo: opus no redator e na Prancheta (design), sonnet nos demais", () => {
  for (const [papel, cfg] of Object.entries(perm.papeis)) assert.equal(cfg.modelo, ["redator", "producao-sites"].includes(papel) ? "opus" : "sonnet", papel);
});

test("prancheta: só lê o lead, anota e grava o site do pacote; sem canal, proposta, descoberta nem mudança no CRM; teto de turnos; anexos existem", () => {
  const p = perm.papeis["producao-sites"];
  assert.deepEqual([...p.ferramentas].sort(), ["lead_ler", "lead_fatos", "relatorio_ler", "lead_nota_adicionar", "site_pacote_salvar", "fila_progresso", "fila_responder"].sort());
  // `site_pacote_salvar` é só da Prancheta
  for (const [papel, cfg] of Object.entries(perm.papeis)) if (papel !== "producao-sites") assert.ok(!cfg.ferramentas.includes("site_pacote_salvar"), papel);
  assert.ok(Number.isInteger(p.maxTurnos) && p.maxTurnos <= 15, "teto de turnos da Prancheta");
  assert.ok(p.anexos.includes("designer.md") && p.anexos.includes("producao-sites/conhecimento/08-okya.md"));
  for (const a of p.anexos) assert.ok(existsSync(aqui(`../${a}`)), `anexo ausente: ${a}`);
  const t = readFileSync(aqui("../producao-sites.md"), "utf8");
  for (const trecho of [/Prancheta/, /designer\.md/, /noindex/, /Fale conosco/, /transbordam/, /Okya/]) assert.match(t, trecho);
});

test("prancheta-galerias: anexos 09, 10 e 11 existem, cada um com até 12 KB, e o prompt cita os três", () => {
  const p = perm.papeis["producao-sites"];
  const docs = ["09-galerias-referencia.md", "10-movimento-e-animacao.md", "11-conceitos-visuais.md"];
  const t = readFileSync(aqui("../producao-sites.md"), "utf8");
  for (const d of docs) {
    const rel = `producao-sites/conhecimento/${d}`;
    assert.ok(p.anexos.includes(rel), `anexo fora do papel: ${rel}`);
    assert.ok(existsSync(aqui(`../${rel}`)), `anexo ausente: ${rel}`);
    assert.ok(statSync(aqui(`../${rel}`)).size <= 12 * 1024, `${d} passa de 12 KB`);
  }
  for (const n of ["09", "10", "11"]) assert.match(t, new RegExp("`" + n + "`"), `producao-sites.md não cita ${n}`);
});

test("prancheta-fluxo: 5 passos citam acervo, 4 lentes e o 12 fica fora do anexo (não cabe no teto), com o designer em 4 lentes", () => {
  const p = perm.papeis["producao-sites"];
  assert.ok(!p.anexos.some((a) => a.includes("12-ferramentas")), "o 12 só entra se couber no teto");
  const t = readFileSync(aqui("../producao-sites.md"), "utf8");
  for (const trecho of [/acervo\.mjs/, /fora do nicho/, /1 conceito, até 2 movimentos e 1 efeito por seção/, /`12`/, /4 lentes/, /concorrentes/]) assert.match(t, trecho);
  const d = readFileSync(aqui("../designer.md"), "utf8");
  for (const l of ["Layout", "Estratégia", "Segurança", "Desempenho"]) assert.match(d, new RegExp("Lente \\d: " + l));
  for (const c of [/150 KB/, /noindex/, /CSP/, /script de terceiro/, /loading="lazy"/]) assert.match(d, c);
});

test("aurora: vê o Hub, propõe e registra; nunca escreve no CRM, nem rascunha canal, nem envia", () => {
  const l = perm.papeis.aurora;
  assert.equal(l.modelo, "sonnet");
  assert.deepEqual(
    [...l.ferramentas].sort(),
    ["leads_buscar", "lead_ler", "lead_fatos", "conversa_ler", "relatorio_ler", "buscas_ler", "lead_mover_propor", "lead_editar_propor", "busca_propor", "tarefa_propor", "ajuste_hub_registrar", "piloto_ler", "conversas_recentes_ler", "campanhas_ler", "propostas_ler", "ponte_ler", "tarefas_ler", "notificacoes_ler", "metricas_ler", "lead_contato_ler", "piloto_pausar_propor", "piloto_retomar_propor", "contato_reagendar_propor", "lead_standby_propor", "fila_dono_decidir_propor", "lead_nota_adicionar", "fila_progresso", "fila_responder"].sort(),
  );
  for (const n of ["lead_etapa_sugerir", "descoberta_pedir", "proposta_rascunhar", "whatsapp_rascunhar", "email_rascunhar"]) assert.ok(!l.ferramentas.includes(n), n);
  // Toda ação da Aurora é proposta (o dono confirma no chat) ou recado; nenhuma escreve direto, além da nota e do ajuste.
  const escreve = l.ferramentas.filter((n) => !/_ler$|_buscar$|_fatos$|_propor$/.test(n));
  assert.deepEqual(escreve.sort(), ["ajuste_hub_registrar", "fila_progresso", "fila_responder", "lead_nota_adicionar"].sort());
});

test("aurora-prompt: escopo e regras literais no agentes/aurora.md", () => {
  const t = readFileSync(aqui("../aurora.md"), "utf8");
  assert.ok(t.length < 3500, "prompt deve ser curto");
  for (const trecho of [/Escopo/, /clique humano/, /preço/i, /em nome do dono/, /piloto automático/, /migração/, /Confirmar/, /contexto\.rota|rota/]) assert.match(t, trecho);
});
