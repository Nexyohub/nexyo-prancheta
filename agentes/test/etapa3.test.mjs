import { test } from "node:test";
import assert from "node:assert/strict";
import { argsDaEtapa3, mcpConfigDaEtapa3, jsonDaResposta, rodarEtapa3Agente, carregarEtapa3 } from "../etapa3.mjs";
import { ferramentasDaEtapa3, ehOPrincipal } from "../etapa3-mcp.mjs";
import { readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { DASH } from "../etapa3.mjs";

// Tudo FICTÍCIO.
const M = {
  versao: 1, cadastro: { segmento: "advocacia", cidade: "Recife", uf: "PE" }, empresa: "Escritório Fictício",
  bio: "Direito de família e sucessões", siteDoLead: { fonte: "https://ficticio.example/", trechos: ["Cuidamos de inventários há anos."] },
  relatorio: { achados: [{ titulo: "A página não tem título principal", evidencia: "não há nenhum título principal (H1)", fonte: "https://ficticio.example/", gravidade: 2 }] },
  servicos: [], itens: [], depoimentos: [], concorrentes: [],
};
const OK = {
  estado: "pronto", material: ["bio:0", "site:0"],
  relatorio: { titulo: "O que medimos no site do escritório", paragrafos: ["Não há um título principal que diga à busca do que a página trata."] },
  proposta: { titulo: "Um site que mostra o escritório de família", diagnostico: [{ medida: "m1", titulo: "Falta o título principal", texto: "Sem ele, a busca não entende a página." }], escopo: [{ nome: "Página nova", entregaveis: ["Título principal claro"] }] },
};
const saidaDoClaude = (resp, turnos = 7) => JSON.stringify({ result: typeof resp === "string" ? resp : JSON.stringify(resp), num_turns: turnos, duration_ms: 1000 });

test("args: só as 3 ferramentas do MCP da etapa 3, sem ferramenta nativa nem sessão", () => {
  const a = argsDaEtapa3({ mcpConfig: "/x/mcp.json" });
  assert.equal(a[a.indexOf("--tools") + 1], "");
  assert.equal(a[a.indexOf("--allowedTools") + 1], "mcp__etapa3__ler_material,mcp__etapa3__medir,mcp__etapa3__conferir_travas");
  assert.ok(a.includes("--strict-mcp-config") && a.includes("--no-session-persistence"));
});

test("mcp config: o arquivo do material vem do runner; nenhuma credencial vai ao MCP", () => {
  const c = mcpConfigDaEtapa3({ arquivoMaterial: "/t/m.json", env: { PATH: "/bin", HOME: "/h", SUPABASE_SERVICE_ROLE_KEY: "x", HUB_AGENTE_TOKEN: "y" } });
  assert.deepEqual(c.mcpServers.etapa3.env, { ETAPA3_MATERIAL: "/t/m.json", PATH: "/bin", HOME: "/h" });
});

test("as ferramentas do MCP: ler, medir e conferir com o mesmo veredito do salvar", async () => {
  const mod = await carregarEtapa3();
  const [ler, medir, conferir] = ferramentasDaEtapa3(mod, M);
  assert.deepEqual(ler.executar().itens.map((i) => i.id), ["bio:0", "site:0"]);
  assert.deepEqual(medir.executar().medidas.map((d) => d.id), ["m1"]);
  assert.deepEqual(conferir.executar({ saida: OK }), { motivos: [] });
  assert.deepEqual(conferir.executar({ saida: JSON.stringify(OK) }), { motivos: [] });
  assert.deepEqual(conferir.executar({ saida: "{" }), { motivos: ["saida não é JSON"] });
  const ruim = structuredClone(OK); ruim.relatorio.paragrafos[0] = "São 12 arquivos de fora que atrasam a página.";
  assert.match(conferir.executar({ saida: ruim }).motivos.join(), /\(12\)/);
});

test("o runner: a trava do salvar confere de novo, o motivo volta à tentativa seguinte e a medição sai por tentativa", async () => {
  const ruim = structuredClone(OK); ruim.relatorio.paragrafos[0] = "Orçamento sem compromisso para o escritório inteiro.";
  const entradas = [];
  const respostas = [saidaDoClaude(ruim, 9), saidaDoClaude("```json\n" + JSON.stringify(OK) + "\n```", 6)];
  const r = await rodarEtapa3Agente({ material: M, rodar: async ({ entrada }) => { entradas.push(entrada); return { codigo: 0, saida: respostas.shift(), erro: "" }; } });
  assert.equal(r.resultado.estado, "pronto");
  assert.equal(r.resultado.tentativas, 2);
  assert.deepEqual(r.medicao.map((m) => m.turnos), [9, 6]);
  assert.match(entradas[1], /tentativa 1: relatorio\.paragrafos\[0\]: fala de preço/);
  assert.match(entradas[0], /Chame `ler_material`/);
});

test("o runner: agente que para ou responde fora do JSON vira refazer depois de 3, sem completar nada", async () => {
  const r = await rodarEtapa3Agente({ material: M, rodar: async () => ({ codigo: 1, saida: "", erro: "x" }) });
  assert.deepEqual(r.resultado, { estado: "refazer", motivo: "o agente parou (código 1)", tentativas: 3 });
  assert.equal(jsonDaResposta("texto"), null);
});

test("bundle: duas cargas ao mesmo tempo esperam o mesmo módulo e não deixam arquivo no cache", async () => {
  const { carregarEtapa3: carregarDeNovo } = await import(`../etapa3.mjs?concorrente=${Date.now()}`); // instância nova, sem cache
  const [a, b] = await Promise.all([carregarDeNovo(), carregarDeNovo()]);
  assert.equal(a, b);
  assert.equal(typeof a.conferirEtapa3, "function");
  const cache = join(DASH, "node_modules", ".cache", "etapa3");
  const meus = existsSync(cache) ? readdirSync(cache).filter((f) => f === `etapa3-${process.pid}.mjs`) : [];
  assert.deepEqual(meus, []);
});

test("servidor MCP: reconhece que é o principal com espaço e acento no caminho", () => {
  const caminho = "/tmp/pasta com espaço/ação/etapa3-mcp.mjs";
  const url = "file:///tmp/pasta%20com%20espa%C3%A7o/a%C3%A7%C3%A3o/etapa3-mcp.mjs";
  assert.equal(ehOPrincipal(url, caminho), true);
  assert.notEqual(url, `file://${caminho}`); // a guarda antiga falhava aqui
  assert.equal(ehOPrincipal(url, undefined), false);
});

test("conferir_travas aceita a saída em texto com cerca ```json, como o runner", async () => {
  const mod = await carregarEtapa3();
  const conferir = ferramentasDaEtapa3(mod, M)[2];
  assert.deepEqual(conferir.executar({ saida: "```json\n" + JSON.stringify(OK) + "\n```" }), { motivos: [] });
});
