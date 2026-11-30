import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  MODELO,
  ESQUEMA,
  montarPedido,
  validarPropostas,
  chamadorSdk,
  chamadorCli,
  escolherMotor,
  analisar,
  paraRegistro,
  limparTexto,
  PRECO_CLAUDE_OPUS_5_5,
  custoEmDolar,
} from "../aprendizado/analisar.mjs";
import { executar } from "../aprendizado/ciclo.mjs";

const CHAVE = "sk-ant-api03-SEGREDO-XYZ-1234567890abcdef";
const PERSONA = "Você é a Helena.\nFale com calma e sem pressa.\nNunca prometa prazo.";

function coletaBase(extra = {}) {
  return {
    janela: { inicio: "2026-10-26T00:00:00.000Z", fim: "2026-11-23T00:00:00.000Z" },
    vazio: false,
    contatos: { total: 40, responderam: 6 },
    porSegmento: [{ chave: "clinicas", contatados: 30, responderam: 6, taxa: 0.2 }],
    porCanal: [{ chave: "whatsapp", contatados: 40, responderam: 6, taxa: 0.15 }],
    abordagens: [{ segmento: "clinicas", respondeu: true, texto: "Oi, falo da clínica? Meu número é [telefone], e-mail [e-mail]" }],
    objecoes: [{ classe: "preco", texto: "Achei caro, me liga no [telefone]" }],
    passagens: [],
    propostas: [],
    descobertas: [],
    notasAtivas: [{ chave: "tom-calmo", texto: "Leads de clínica respondem melhor a tom calmo." }],
    configAtiva: [],
    ...extra,
  };
}

function proposta(extra = {}) {
  return {
    tipo: "abordagem",
    chave: "abordagem:clinicas",
    titulo: "Abrir pela agenda",
    antes: "",
    depois: "Oi! Vi que a clínica abre aos sábados. Posso mostrar como encher a agenda?",
    evidencia: { numeros: [{ rotulo: "taxa de resposta em clínicas", valor: "20%" }], exemplos: ["Achei caro"] },
    nota: { chave: "agenda-clinica", texto: "Clínicas respondem quando a abertura fala de agenda.", papeis: ["redator", "atendente"] },
    ...extra,
  };
}

const tres = () => ({
  propostas: [
    proposta(),
    proposta({
      tipo: "persona",
      chave: "persona:helena",
      antes: "Fale com calma e sem pressa.",
      depois: "Fale com calma, sem pressa, e cite o nome da clínica.",
      nota: { chave: "persona-nome", texto: "Citar o nome da clínica aumenta respostas.", papeis: ["atendente"] },
    }),
    proposta({ tipo: "followup", chave: "followup:padrao", antes: "", depois: "Segundo contato em 3 dias." }),
  ],
});

function clienteFalso({ mensagem, erro } = {}) {
  const chamadas = [];
  return {
    chamadas,
    beta: {
      messages: {
        stream(params) {
          chamadas.push(params);
          return {
            finalMessage: async () => {
              if (erro) throw erro;
              return mensagem ?? {
                model: MODELO,
                stop_reason: "end_turn",
                content: [{ type: "thinking", thinking: "..." }, { type: "text", text: JSON.stringify(tres()) }],
                usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 10, cache_creation_input_tokens: 5 },
              };
            },
          };
        },
      },
    },
  };
}

function spawnFalso(saida, codigo = 0, { nuncaFecha = false, stdinErro = false } = {}) {
  const chamadas = [];
  const fn = (bin, args, opcoes) => {
    const filho = new EventEmitter();
    filho.stdout = new EventEmitter();
    filho.stderr = new EventEmitter();
    let entrada = "";
    filho.stdin = new EventEmitter();
    filho.stdin.write = (t) => (entrada += t);
    filho.stdin.end = (t) => {
      if (t) entrada += t;
      if (stdinErro) setImmediate(() => filho.stdin.emit("error", Object.assign(new Error("write EPIPE"), { code: "EPIPE" })));
      if (nuncaFecha) return;
      setImmediate(() => { filho.stdout.emit("data", Buffer.from(saida)); filho.emit("close", codigo); });
    };
    filho.mortes = [];
    filho.kill = (sinal) => filho.mortes.push(sinal);
    fn.filhos.push(filho);
    chamadas.push({ bin, args, opcoes, entrada: () => entrada });
    return filho;
  };
  fn.chamadas = chamadas;
  fn.filhos = [];
  return fn;
}

const saidaCli = (obj) =>
  JSON.stringify({
    type: "result",
    subtype: "success",
    is_error: false,
    result: JSON.stringify(obj),
    structured_output: obj,
    usage: { input_tokens: 2, cache_creation_input_tokens: 1300, cache_read_input_tokens: 0, output_tokens: 130 },
    modelUsage: { "claude-opus-5-5": { inputTokens: 2, outputTokens: 130 } },
  });

test("ESQUEMA fecha os objetos e lista os cinco tipos", () => {
  assert.equal(ESQUEMA.additionalProperties, false);
  const item = ESQUEMA.properties.propostas.items;
  assert.equal(item.additionalProperties, false);
  assert.deepEqual(item.properties.tipo.enum, ["persona", "abordagem", "icp", "followup", "feature"]);
  assert.equal(item.properties.evidencia.additionalProperties, false);
  assert.equal(item.properties.nota.additionalProperties, false);
  assert.deepEqual(item.properties.nota.properties.papeis.items.enum, ["redator", "prospector", "qualificador", "atendente"]);
});

test("montarPedido põe a persona entre marcadores e não vaza telefone nem e-mail da coleta", () => {
  const c = coletaBase({ objecoes: [{ classe: "preco", texto: "liga 11 98765-4321 ou ana@ex.com" }] });
  const p = montarPedido(c, { persona: PERSONA });
  assert.match(p.system, /no máximo 6/i);
  assert.ok(p.user.includes(PERSONA));
  assert.doesNotMatch(p.user, /98765/);
  assert.doesNotMatch(p.user, /ana@ex\.com/);
  assert.ok(p.user.includes("2026-10-26T00:00:00.000Z"));
});

test("montarPedido mantém íntegra a config ativa não-persona", () => {
  const c = coletaBase({ configAtiva: [{ chave: "followup:padrao", conteudo: "Ligar 2026-11-09 às 10h" }] });
  const p = montarPedido(c, { persona: null });
  assert.ok(p.user.includes("Ligar 2026-11-09 às 10h"));
});

test("saída válida com 3 propostas dá 3 válidas", () => {
  const r = validarPropostas(tres(), { persona: PERSONA });
  assert.equal(r.validas.length, 3);
  assert.deepEqual(r.descartadas, []);
});

test("e-mail no exemplo é descartado como dado_pessoal", () => {
  const r = validarPropostas({ propostas: [proposta({ evidencia: { numeros: [{ rotulo: "x", valor: "3" }], exemplos: ["escreve pra ana@ex.com"] } })] }, { persona: PERSONA });
  assert.deepEqual(r.descartadas, [{ indice: 0, motivo: "dado_pessoal" }]);
});

test("telefone no depois ou na nota é descartado como dado_pessoal", () => {
  const a = validarPropostas({ propostas: [proposta({ depois: "Chama no (11) 98765-4321" })] }, { persona: PERSONA });
  const b = validarPropostas({ propostas: [proposta({ nota: { chave: "abc", texto: "Ligar para 11987654321 sempre.", papeis: ["redator"] } })] }, { persona: PERSONA });
  assert.equal(a.descartadas[0].motivo, "dado_pessoal");
  assert.equal(b.descartadas[0].motivo, "dado_pessoal");
});

test("persona com trecho inexistente ou repetido é descartada como trecho", () => {
  const p = (antes) => proposta({ tipo: "persona", chave: "persona:helena", antes, depois: "outro texto" });
  assert.equal(validarPropostas({ propostas: [p("não existe isto")] }, { persona: PERSONA }).descartadas[0].motivo, "trecho");
  assert.equal(validarPropostas({ propostas: [p("a")] }, { persona: PERSONA }).descartadas[0].motivo, "trecho");
  assert.equal(validarPropostas({ propostas: [p("")] }, { persona: PERSONA }).descartadas[0].motivo, "trecho");
  assert.equal(validarPropostas({ propostas: [p("Fale com calma")] }, { persona: null }).descartadas[0].motivo, "trecho");
});

test("sem número é descartada como sem_numero", () => {
  const r = validarPropostas({ propostas: [proposta({ evidencia: { numeros: [], exemplos: [] } })] }, { persona: PERSONA });
  assert.deepEqual(r.descartadas, [{ indice: 0, motivo: "sem_numero" }]);
});

test("depois igual ao antes é descartada", () => {
  const r = validarPropostas({ propostas: [proposta({ antes: "igual", depois: "igual" })] }, { persona: PERSONA });
  assert.equal(r.descartadas[0].motivo, "sem_mudanca");
});

test("tipo e chave seguem as travas do banco e a chave fixa é mapeada pelo tipo", () => {
  const r = validarPropostas(
    {
      propostas: [
        proposta({ tipo: "outro" }),
        proposta({ chave: "abordagem:Clínicas Grandes!" }),
        proposta({ tipo: "icp", chave: "icp:qualquer", depois: "Clínicas com 3+ dentistas" }),
        proposta({ tipo: "followup", chave: "abordagem:x", depois: "3 dias" }),
        proposta({ chave: "clinicas" }),
      ],
    },
    { persona: PERSONA },
  );
  assert.deepEqual(r.descartadas.map((d) => [d.indice, d.motivo]), [[0, "tipo"], [1, "chave"], [4, "chave"]]);
  assert.deepEqual(r.validas.map((v) => v.chave), ["icp:prioridade", "followup:padrao"]);
});

test("nota fora das travas é descartada", () => {
  const n = (nota) => validarPropostas({ propostas: [proposta({ nota })] }, { persona: PERSONA }).descartadas[0]?.motivo;
  assert.equal(n({ chave: "Ab", texto: "texto com mais de dez", papeis: ["redator"] }), "nota");
  assert.equal(n({ chave: "abc", texto: "curto", papeis: ["redator"] }), "nota");
  assert.equal(n({ chave: "abc", texto: "x".repeat(401), papeis: ["redator"] }), "nota");
  assert.equal(n({ chave: "abc", texto: "texto com mais de dez", papeis: ["chefe"] }), "nota");
});

test("antes de não-persona tem de casar com a config ativa", () => {
  const c = { persona: PERSONA, config: { "followup:padrao": "Segundo contato em 5 dias." } };
  const ruim = validarPropostas({ propostas: [proposta({ tipo: "followup", chave: "followup:padrao", antes: "", depois: "3 dias" })] }, c);
  const bom = validarPropostas({ propostas: [proposta({ tipo: "followup", chave: "followup:padrao", antes: "Segundo contato em 5 dias.", depois: "3 dias" })] }, c);
  assert.equal(ruim.descartadas[0].motivo, "antes");
  assert.equal(bom.validas.length, 1);
});

test("sem versão ativa, antes de não-persona tem de ser vazio", () => {
  const c = { persona: PERSONA, config: {} };
  const inventado = validarPropostas({ propostas: [proposta({ tipo: "abordagem", chave: "abordagem:dentista", antes: "Oi [telefone], tudo bem?", depois: "Olá, doutor" })] }, c);
  const vazio = validarPropostas({ propostas: [proposta({ tipo: "abordagem", chave: "abordagem:dentista", antes: "", depois: "Olá, doutor" })] }, c);
  const semConfig = validarPropostas({ propostas: [proposta({ tipo: "icp", chave: "icp:prioridade", antes: "qualquer", depois: "dentistas" })] }, { persona: PERSONA });
  assert.equal(inventado.descartadas[0].motivo, "antes");
  assert.equal(vazio.validas.length, 1);
  assert.equal(semConfig.descartadas[0].motivo, "antes");
});

test("mais de 6 propostas: o excesso é descartado e exemplos ficam em 3", () => {
  const muitas = Array.from({ length: 8 }, () => proposta({ evidencia: { numeros: [{ rotulo: "n", valor: "1" }], exemplos: ["a", "b", "c", "d"] } }));
  const r = validarPropostas({ propostas: muitas }, { persona: PERSONA });
  assert.equal(r.validas.length, 6);
  assert.deepEqual(r.descartadas.map((d) => d.motivo), ["excesso", "excesso"]);
  assert.equal(r.validas[0].evidencia.exemplos.length, 3);
});

test("evidência com 10+ dígitos após tirar separadores é dado_pessoal, como no banco", () => {
  const r = validarPropostas({ propostas: [proposta({ evidencia: { numeros: [{ rotulo: "período", valor: "2026-11-09 2026-11-16" }], exemplos: [] } })] }, { persona: PERSONA });
  assert.equal(r.descartadas[0].motivo, "dado_pessoal");
});

test("bruto malformado vira zero propostas", () => {
  assert.deepEqual(validarPropostas(null, { persona: null }), { validas: [], descartadas: [] });
  assert.deepEqual(validarPropostas({ propostas: [null] }, { persona: null }).descartadas, [{ indice: 0, motivo: "formato" }]);
});

test("chamadorSdk usa o modelo, fallback, esforço e o esquema", async () => {
  const cliente = clienteFalso();
  const r = await chamadorSdk(cliente)({ system: "S", user: "U" });
  const p = cliente.chamadas[0];
  assert.equal(p.model, "claude-opus-5-5");
  assert.equal(p.fallbacks, "default");
  assert.deepEqual(p.betas, ["server-side-fallback-2026-07-01"]);
  assert.deepEqual(p.thinking, { type: "adaptive" });
  assert.equal(p.output_config.effort, "high");
  assert.deepEqual(p.output_config.format, { type: "json_schema", schema: ESQUEMA });
  assert.equal(p.system, "S");
  assert.deepEqual(p.messages, [{ role: "user", content: "U" }]);
  assert.equal(JSON.parse(r.texto).propostas.length, 3);
  assert.deepEqual(r.uso, { entrada: 115, saida: 50 });
  assert.equal(r.modelo, MODELO);
});

test("refusal lança recusa", async () => {
  const cliente = clienteFalso({ mensagem: { model: MODELO, stop_reason: "refusal", content: [], usage: { input_tokens: 1, output_tokens: 0 } } });
  await assert.rejects(chamadorSdk(cliente)({ system: "S", user: "U" }), /recusa/);
});

test("erro do cliente com a chave na mensagem é relançado sem a chave", async () => {
  const cliente = clienteFalso({ erro: new Error(`401 invalid x-api-key ${CHAVE}`) });
  await assert.rejects(chamadorSdk(cliente, { segredos: [CHAVE] })({ system: "S", user: "U" }), (e) => {
    assert.doesNotMatch(e.message, /SEGREDO/);
    assert.match(e.message, /401/);
    return true;
  });
  const outro = clienteFalso({ erro: new Error(`falhou com sk-ant-api03-OUTRA-chave-qualquer`) });
  await assert.rejects(chamadorSdk(outro)({ system: "S", user: "U" }), (e) => !/OUTRA/.test(e.message));
});

test("chamadorCli: system por argumento, user por stdin, sem ANTHROPIC_API_KEY e sem ferramenta", async () => {
  const fn = spawnFalso(saidaCli(tres()));
  const env = { PATH: "/bin", HOME: "/h", ANTHROPIC_API_KEY: CHAVE, CRM_SUPABASE_SERVICE_KEY: "x" };
  const r = await chamadorCli({ bin: "/x/claude", spawnFn: fn, env })({ system: "SISTEMA", user: "USUARIO" });
  const c = fn.chamadas[0];
  assert.equal(c.bin, "/x/claude");
  const i = c.args.indexOf("--system-prompt");
  assert.equal(c.args[i + 1], "SISTEMA");
  assert.ok(!c.args.includes("USUARIO"));
  assert.equal(c.entrada(), "USUARIO");
  assert.equal(c.args[c.args.indexOf("--json-schema") + 1], JSON.stringify(ESQUEMA));
  assert.equal(c.args[c.args.indexOf("--tools") + 1], "");
  assert.ok(c.args.includes("--strict-mcp-config"));
  assert.equal(c.args[c.args.indexOf("--output-format") + 1], "json");
  assert.equal(c.args[c.args.indexOf("--model") + 1], "opus");
  assert.equal(c.opcoes.env.ANTHROPIC_API_KEY, undefined);
  assert.equal(c.opcoes.env.CRM_SUPABASE_SERVICE_KEY, undefined);
  assert.equal(c.opcoes.env.HOME, "/h");
  assert.equal(JSON.parse(r.texto).propostas.length, 3);
  assert.deepEqual(r.uso, { entrada: 1302, saida: 130 });
  assert.equal(r.modelo, "claude-opus-5-5");
});

test("chamadorCli sem structured_output usa result; erro e código não-zero lançam", async () => {
  const s = JSON.stringify({ type: "result", is_error: false, result: '{"propostas":[]}', usage: { input_tokens: 1, output_tokens: 1 }, modelUsage: {} });
  const r = await chamadorCli({ spawnFn: spawnFalso(s), env: {} })({ system: "S", user: "U" });
  assert.equal(r.texto, '{"propostas":[]}');
  const erro = JSON.stringify({ type: "result", is_error: true, subtype: "error_max_turns", result: "x" });
  await assert.rejects(chamadorCli({ spawnFn: spawnFalso(erro), env: {} })({ system: "S", user: "U" }), /error_max_turns/);
  await assert.rejects(chamadorCli({ spawnFn: spawnFalso("", 1), env: {} })({ system: "S", user: "U" }), /código 1/);
});

test("escolherMotor: CLI sem chave real, SDK com chave sk-ant", async () => {
  assert.equal((await escolherMotor({})).motor, "cli");
  assert.equal((await escolherMotor({ ANTHROPIC_API_KEY: "abcd" })).motor, "cli");
  const sdk = await escolherMotor({ ANTHROPIC_API_KEY: CHAVE }, { importar: async () => ({ default: class { constructor(o) { this.o = o; } } }) });
  assert.equal(sdk.motor, "sdk");
  assert.equal(typeof sdk.chamar, "function");
});

test("coleta vazia não chama o cliente e devolve 0 propostas", async () => {
  const cliente = clienteFalso();
  const r = await analisar({ coleta: coletaBase({ vazio: true }), persona: PERSONA, chamar: chamadorSdk(cliente) });
  assert.equal(cliente.chamadas.length, 0);
  assert.deepEqual(r.propostas, []);
  assert.deepEqual(r.uso, { entrada: 0, saida: 0 });
});

test("analisar pelo SDK: pedido sem telefone/e-mail, 3 propostas válidas", async () => {
  const cliente = clienteFalso();
  const c = coletaBase({ abordagens: [{ segmento: "clinicas", respondeu: true, texto: "fala 11 98765-4321 / bia@x.com.br" }] });
  const r = await analisar({ coleta: c, persona: PERSONA, chamar: chamadorSdk(cliente) });
  const enviado = JSON.stringify(cliente.chamadas[0]);
  assert.doesNotMatch(enviado, /98765|bia@x/);
  assert.equal(cliente.chamadas[0].model, "claude-opus-5-5");
  assert.equal(cliente.chamadas[0].fallbacks, "default");
  assert.equal(r.propostas.length, 3);
  assert.equal(r.modelo, MODELO);
});

test("analisar com saída que não é JSON lança saida_invalida", async () => {
  const chamar = async () => ({ texto: "não sei", uso: { entrada: 1, saida: 1 }, modelo: "m" });
  await assert.rejects(analisar({ coleta: coletaBase(), persona: null, chamar }), /saida_invalida/);
});

test("paraRegistro achata a nota nos campos da RPC", () => {
  const [r] = paraRegistro([proposta()]);
  assert.deepEqual(Object.keys(r).sort(), ["antes", "chave", "depois", "evidencia", "nota_chave", "nota_papeis", "nota_texto", "tipo", "titulo"]);
  assert.equal(r.nota_chave, "agenda-clinica");
});

function fetchFalso({ orgs = [{ id: "o1" }], config = [], rpc = 200, ultimo = [], novidade = ["crm_events"], hoje = [] } = {}) {
  const chamadas = [];
  const fn = async (url, init = {}) => {
    chamadas.push({ url, init });
    const u = new URL(url);
    const nome = u.pathname.split("/rest/v1/")[1];
    if (nome === "hub_aprendizado_ciclos") {
      const dados = u.searchParams.get("modelo") === "not.is.null" ? hoje : ultimo;
      return { status: 200, ok: true, json: async () => dados };
    }
    if (u.searchParams.get("limit") === "1") return { status: 200, ok: true, json: async () => (novidade.includes(nome) ? [{ id: "x" }] : []) };
    if (u.pathname.endsWith("/rpc/hub_aprendizado_registrar")) {
      const corpo = rpc < 300 ? { ciclo_id: "c1", propostas: 3, puladas: 0 } : { code: "23514", message: "violates check constraint \"nota_sem_email\" SERVICE-SECRETA" };
      return { status: rpc, ok: rpc < 300, json: async () => corpo, text: async () => "x" };
    }
    const tabela = u.pathname.split("/rest/v1/")[1];
    const dados = {
      orgs,
      crm_leads: [{ id: "l1", segmento: "clinicas", origem: "x", stage_key: "respondeu", contatado_em: "2026-11-22T20:00:00Z", created_at: "2026-11-22T20:00:00Z" }],
      crm_events: [{ lead_id: "l1", tipo: "whatsapp", texto: "oi", created_at: "2026-11-22T20:00:00Z" }],
      hub_config_versoes: config,
    }[tabela] ?? [];
    return { status: 200, ok: true, json: async () => dados };
  };
  fn.chamadas = chamadas;
  return fn;
}

const ENV = { CRM_SUPABASE_URL: "https://db.exemplo", CRM_SUPABASE_SERVICE_KEY: "SERVICE-SECRETA" };
const chamarFalso = (obj = tres()) => {
  const fn = async (p) => {
    fn.pedidos.push(p);
    return { texto: JSON.stringify(obj), uso: { entrada: 10, saida: 5 }, modelo: MODELO };
  };
  fn.pedidos = [];
  return fn;
};

test("ciclo sem --gravar não grava; com --gravar chama a RPC com o formato do banco", async () => {
  const logs = [];
  const agora = new Date("2026-11-23T10:00:00Z");
  const f1 = fetchFalso();
  await executar({ argv: [], env: ENV, fetchFn: f1, chamar: chamarFalso(), agora, log: (l) => logs.push(l), lerArquivo: () => PERSONA });
  assert.ok(!f1.chamadas.some((c) => c.url.includes("/rpc/")));

  const f2 = fetchFalso({ config: [{ chave: "persona:helena", conteudo: PERSONA }] });
  await executar({ argv: ["--org", "o9", "--gravar", "--semanas", "2"], env: ENV, fetchFn: f2, chamar: chamarFalso(), agora, log: (l) => logs.push(l) });
  assert.ok(f2.chamadas.some((c) => c.url.includes("/crm_events?") && c.url.includes("created_at=gte.2026-11-09T10:00:00.000Z")), "o acumulado lê 2 semanas");
  const rpc = f2.chamadas.find((c) => c.url.endsWith("/rest/v1/rpc/hub_aprendizado_registrar"));
  assert.equal(rpc.init.method, "POST");
  assert.equal(rpc.init.headers.apikey, "SERVICE-SECRETA");
  assert.equal(rpc.init.headers.authorization, "Bearer SERVICE-SECRETA");
  const corpo = JSON.parse(rpc.init.body);
  assert.equal(corpo.p_org, "o9");
  assert.equal(corpo.p_ciclo.janela_inicio, "2026-11-20T10:00:00.000Z");
  assert.equal(corpo.p_ciclo.janela_fim, "2026-11-23T10:00:00.000Z");
  assert.equal(corpo.p_ciclo.modelo, MODELO);
  assert.equal(corpo.p_ciclo.tokens_entrada, 10);
  assert.equal(corpo.p_ciclo.tokens_saida, 5);
  assert.equal(corpo.p_ciclo.custo_usd, custoEmDolar({ entrada: 10, saida: 5 }));
  assert.equal(corpo.p_ciclo.resumo.teto, 10);
  assert.equal(corpo.p_propostas.length, 3);
  assert.ok(corpo.p_propostas[0].nota_chave);
  assert.ok(!f2.chamadas.some((c) => c.url.includes("/rest/v1/orgs")));

  for (const l of logs) {
    assert.doesNotMatch(l, /SERVICE-SECRETA|Abrir pela agenda|oi/);
    const o = JSON.parse(l);
    assert.deepEqual(Object.keys(o).sort(), ["custo", "descartadas", "janela", "org", "propostas", "tokens", "vazio"]);
  }
});

test("ciclo usa a persona do arquivo quando não há persona ativa e grava --saida", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-"));
  const saida = join(dir, "s.json");
  const chamar = chamarFalso();
  await executar({ argv: ["--org", "o1", "--persona", "/p.md", "--saida", saida, "--desde", "2026-11-01"], env: ENV, fetchFn: fetchFalso(), chamar, agora: new Date("2026-11-23T10:00:00Z"), log: () => {}, lerArquivo: () => PERSONA });
  assert.ok(chamar.pedidos[0].user.includes(PERSONA));
  const s = JSON.parse(readFileSync(saida, "utf8"));
  assert.equal(s[0].org, "o1");
  assert.equal(s[0].janela.inicio, "2026-11-01T00:00:00.000Z");
  assert.equal(s[0].propostas.length, 3);
});

test("ciclo: falha da RPC não vaza a chave do banco", async () => {
  const f = fetchFalso({ rpc: 400 });
  await assert.rejects(
    executar({ argv: ["--gravar"], env: ENV, fetchFn: f, chamar: chamarFalso(), agora: new Date(), log: () => {} }),
    (e) => /HTTP 400/.test(e.message) && !/SERVICE-SECRETA/.test(e.message),
  );
});

test("ciclo: falha da RPC loga code e message do PostgREST sem a chave", async () => {
  const logs = [];
  await assert.rejects(
    executar({ argv: ["--gravar"], env: ENV, fetchFn: fetchFalso({ rpc: 400 }), chamar: chamarFalso(), agora: new Date(), log: (l) => logs.push(l) }),
    (e) => /HTTP 400 23514 violates check constraint/.test(e.message) && !/SERVICE-SECRETA/.test(e.message),
  );
  assert.match(logs.join("\n"), /23514.*nota_sem_email/);
  assert.doesNotMatch(logs.join("\n"), /SERVICE-SECRETA/);
});

test("ciclo: --persona sem --org é erro claro e não lê nada", async () => {
  const f = fetchFalso();
  const chamar = chamarFalso();
  await assert.rejects(
    executar({ argv: ["--persona", "/p.md", "--gravar"], env: ENV, fetchFn: f, chamar, agora: new Date(), log: () => {}, lerArquivo: () => PERSONA }),
    /--persona exige --org/,
  );
  assert.equal(f.chamadas.length, 0);
  assert.equal(chamar.pedidos.length, 0);
});

test("ciclo: --persona acima de 20000 caracteres é erro antes de chamar o Claude", async () => {
  const f = fetchFalso();
  const chamar = chamarFalso();
  await assert.rejects(
    executar({ argv: ["--org", "o1", "--persona", "/p.md"], env: ENV, fetchFn: f, chamar, agora: new Date(), log: () => {}, lerArquivo: () => "x".repeat(20001) }),
    /--persona passa de 20000 caracteres/,
  );
  assert.equal(chamar.pedidos.length, 0);
  const ok = chamarFalso();
  await executar({ argv: ["--org", "o1", "--persona", "/p.md"], env: ENV, fetchFn: fetchFalso(), chamar: ok, agora: new Date("2026-11-23T10:00:00Z"), log: () => {}, lerArquivo: () => PERSONA + "x".repeat(20000 - PERSONA.length) });
  assert.equal(ok.pedidos.length, 1);
});

test("ciclo exige a URL e a chave do banco", async () => {
  await assert.rejects(executar({ argv: [], env: {}, fetchFn: fetchFalso(), chamar: chamarFalso(), log: () => {} }), /CRM_SUPABASE_URL/);
});

test("montarPedido tira persona:helena da configAtiva: a persona aparece uma vez", () => {
  const c = coletaBase({ configAtiva: [{ chave: "persona:helena", conteudo: PERSONA }, { chave: "icp:prioridade", conteudo: "Clínicas" }] });
  const p = montarPedido(c, { persona: PERSONA });
  assert.equal(p.user.split("Nunca prometa prazo.").length - 1, 1);
  assert.ok(p.user.includes('"icp:prioridade"'));
});

test("chamadorCli: spawn sem shell e com cwd fixo fora do repositório", async () => {
  const fn = spawnFalso(saidaCli(tres()));
  await chamadorCli({ spawnFn: fn, env: {} })({ system: "S", user: "U" });
  const o = fn.chamadas[0].opcoes;
  assert.equal(o.shell, false);
  assert.equal(o.cwd, tmpdir());
});

test("chamadorCli: timeout mata o filho e rejeita com tempo esgotado", async () => {
  const fn = spawnFalso("", 0, { nuncaFecha: true });
  await assert.rejects(chamadorCli({ spawnFn: fn, env: {}, timeoutMs: 20 })({ system: "S", user: "U" }), /tempo esgotado/);
  assert.deepEqual(fn.filhos[0].mortes, ["SIGTERM"]);
});

test("chamadorCli: EPIPE no stdin não derruba o processo; o código de saída vira o erro", async () => {
  const fn = spawnFalso("", 1, { stdinErro: true });
  await assert.rejects(chamadorCli({ spawnFn: fn, env: {} })({ system: "S", user: "U" }), /código 1/);
});

test("\\u0000 e surrogate solto saem de todo texto antes de gravar", () => {
  assert.equal(limparTexto("a\u0000b\ud800c\udc00d😀"), "abcd😀");
  const r = validarPropostas({ propostas: [proposta({ titulo: "T\u0000", depois: "Abrir\ud83d pela agenda", evidencia: { numeros: [{ rotulo: "x\udfff", valor: "20%" }], exemplos: ["a\u0000"] } })] }, { persona: PERSONA });
  assert.equal(r.validas.length, 1);
  const [g] = paraRegistro(r.validas);
  assert.doesNotMatch(JSON.stringify(g), /\\u0000|\\ud8|\\udc|\\udf/);
  assert.equal(g.depois, "Abrir pela agenda");
  const [h] = paraRegistro([proposta({ titulo: "x\u0000y" })]);
  assert.equal(h.titulo, "xy");
});

test("paraRegistro: base só nas propostas de persona e só quando pedida", () => {
  const lista = tres().propostas;
  const sem = paraRegistro(lista);
  assert.ok(sem.every((p) => !("base" in p)));
  const com = paraRegistro(lista, { base: PERSONA });
  assert.deepEqual(com.map((p) => p.base), [undefined, PERSONA, undefined]);
});

test("ciclo: persona do --persona sem versão ativa leva base íntegra; com versão ativa, sem base", async () => {
  const comTelefone = PERSONA + "\nContato da empresa: 11 98765-4321.";
  const f1 = fetchFalso();
  await executar({ argv: ["--org", "o1", "--persona", "/p.md", "--gravar"], env: ENV, fetchFn: f1, chamar: chamarFalso(), agora: new Date("2026-11-23T10:00:00Z"), log: () => {}, lerArquivo: () => comTelefone });
  const c1 = JSON.parse(f1.chamadas.find((c) => c.url.includes("/rpc/")).init.body);
  const persona1 = c1.p_propostas.filter((p) => p.tipo === "persona");
  assert.equal(persona1.length, 1);
  assert.equal(persona1[0].base, comTelefone);
  assert.ok(c1.p_propostas.filter((p) => p.tipo !== "persona").every((p) => !("base" in p)));

  const f2 = fetchFalso({ config: [{ chave: "persona:helena", conteudo: PERSONA }] });
  await executar({ argv: ["--org", "o1", "--persona", "/p.md", "--gravar"], env: ENV, fetchFn: f2, chamar: chamarFalso(), agora: new Date("2026-11-23T10:00:00Z"), log: () => {}, lerArquivo: () => comTelefone });
  const c2 = JSON.parse(f2.chamadas.find((c) => c.url.includes("/rpc/")).init.body);
  assert.equal(c2.p_propostas.filter((p) => p.tipo === "persona").length, 1);
  assert.ok(c2.p_propostas.every((p) => !("base" in p)));
});

test("followup com frase pronta entre aspas é descartado; intenção passa", () => {
  const frase = proposta({ tipo: "followup", chave: "followup:padrao", depois: 'Toque 2 por WhatsApp: "Oi, tudo bem? Aqui é da Nexyo, mandei um e-mail sobre o site."' });
  const curva = proposta({ tipo: "followup", chave: "followup:padrao", depois: "Toque 2 por WhatsApp: “Oi, tudo bem? Aqui é da Nexyo, mandei um e-mail sobre o site.”" });
  const intencao = proposta({ tipo: "followup", chave: "followup:padrao", depois: "Toque 2 por WhatsApp, curto, no tom do Mateus: retomar o e-mail e perguntar se faz sentido conversar." });
  const r = validarPropostas({ propostas: [frase, curva, intencao] }, { persona: null, config: {} });
  assert.deepEqual(r.descartadas.map((d) => d.motivo), ["frase_pronta", "frase_pronta"]);
  assert.equal(r.validas.length, 1);
});

test("persona: aspas já presentes no trecho antigo não contam; frase pronta nova conta", () => {
  const persona = 'Você é a Helena.\nDiga "Justo" quando for engano.\nNunca prometa prazo.';
  const mantem = proposta({ tipo: "persona", chave: "persona:helena", antes: 'Diga "Justo" quando for engano.', depois: 'Diga "Justo" quando for engano.\nDiante de mensagem automática, responda uma vez, curto, perguntando quem cuida do site.' });
  const nova = proposta({ tipo: "persona", chave: "persona:helena", antes: 'Diga "Justo" quando for engano.', depois: 'Diga "Justo" quando for engano.\nResponda: "Oi, aqui é a Helena da Nexyo, quem cuida do site?"' });
  const r = validarPropostas({ propostas: [mantem, nova] }, { persona, config: {} });
  assert.deepEqual(r.descartadas, [{ indice: 1, motivo: "frase_pronta" }]);
  assert.equal(r.validas.length, 1);
});

test("o pedido proíbe frase pronta em persona e followup", () => {
  const { system } = montarPedido(coletaBase(), { persona: PERSONA });
  assert.match(system, /frase pronta/);
  assert.match(system, /intenção/);
});

test("montarPedido separa a coleta recente do acumulado, que vai só com agregados", () => {
  const acumulado = { janela: { inicio: "2026-10-01T00:00:00.000Z", fim: "2026-11-23T00:00:00.000Z" }, contatos: { total: 300, responderam: 30 }, porSegmento: [{ chave: "lojas", contatados: 200, responderam: 10, taxa: 0.05 }], porCanal: [] };
  const p = montarPedido(coletaBase({ acumulado }), { persona: PERSONA });
  const [recente, resto] = p.user.split("ACUMULADO");
  assert.ok(resto, "o pedido tem um bloco ACUMULADO");
  assert.match(recente, /RECENTE/);
  assert.doesNotMatch(recente, /"lojas"/);
  assert.match(resto, /"lojas"/);
  assert.match(p.system, /janela recente acrescenta evidência/);
});

test("preço do claude-opus-5-5 e custo em dólar por tokens", () => {
  assert.deepEqual(PRECO_CLAUDE_OPUS_5_5, { modelo: "claude-opus-5-5", entradaPorMilhao: 4, saidaPorMilhao: 20 });
  assert.equal(custoEmDolar({ entrada: 1_000_000, saida: 100_000 }), 6);
  assert.equal(custoEmDolar({ entrada: 1302, saida: 130 }), 0.0078);
});

test("custo: CLI usa total_cost_usd quando vem; sem ele, e no SDK, tokens vezes o preço", async () => {
  const comCusto = JSON.stringify({ ...JSON.parse(saidaCli(tres())), total_cost_usd: 0.4321 });
  const a = await analisar({ coleta: coletaBase(), persona: PERSONA, chamar: chamadorCli({ spawnFn: spawnFalso(comCusto), env: {} }) });
  assert.equal(a.custo, 0.4321);
  const b = await analisar({ coleta: coletaBase(), persona: PERSONA, chamar: chamadorCli({ spawnFn: spawnFalso(saidaCli(tres())), env: {} }) });
  assert.equal(b.custo, custoEmDolar(b.uso));
  const c = await analisar({ coleta: coletaBase(), persona: PERSONA, chamar: chamadorSdk(clienteFalso()) });
  assert.equal(c.custo, custoEmDolar(c.uso));
  const vazio = await analisar({ coleta: coletaBase({ vazio: true }), persona: PERSONA, chamar: chamadorSdk(clienteFalso()) });
  assert.equal(vazio.custo, 0);
});

const corpoDoRegistro = (f) => JSON.parse(f.chamadas.find((c) => c.url.endsWith("/rpc/hub_aprendizado_registrar")).init.body);
const AGORA = new Date("2026-11-23T13:00:00Z");

test("ciclo: sem novidade não chama o motor e grava um ciclo sem_novidade", async () => {
  const f = fetchFalso({ ultimo: [{ criado_em: "2026-11-23T11:00:00.123456+00:00" }], novidade: [] });
  const chamar = chamarFalso();
  const logs = [];
  await executar({ argv: ["--org", "o1", "--gravar"], env: ENV, fetchFn: f, chamar, agora: AGORA, log: (l) => logs.push(l) });
  assert.equal(chamar.pedidos.length, 0);
  const c = corpoDoRegistro(f);
  assert.equal(c.p_ciclo.resumo.sem_novidade, true);
  assert.equal(c.p_ciclo.resumo.teto, 10);
  assert.deepEqual(c.p_propostas, []);
  assert.equal(c.p_ciclo.tokens_entrada, 0);
  assert.equal(c.p_ciclo.tokens_saida, 0);
  assert.equal(c.p_ciclo.modelo, null);
  const leituras = f.chamadas.filter((x) => new URL(x.url).searchParams.get("limit") === "1" && !x.url.includes("hub_aprendizado_ciclos"));
  assert.deepEqual(leituras.map((x) => new URL(x.url).pathname.split("/rest/v1/")[1]).sort(), ["crm_events", "crm_respostas", "hub_aprendizado_propostas", "mensagens"]);
  for (const x of leituras) {
    const q = new URL(x.url).searchParams;
    assert.equal(q.get("org_id"), "eq.o1");
    const coluna = { crm_events: "created_at", mensagens: "criado_em", crm_respostas: "criado_em", hub_aprendizado_propostas: "decidido_em" }[new URL(x.url).pathname.split("/rest/v1/")[1]];
    assert.equal(q.get(coluna), "gt.2026-11-23T11:00:00.123Z");
  }
  const ultimo = new URL(f.chamadas.find((x) => x.url.includes("hub_aprendizado_ciclos")).url).searchParams;
  assert.equal(ultimo.get("org_id"), "eq.o1");
  assert.equal(ultimo.get("resumo->>teto_atingido"), "is.null");
  const crm = new URL(leituras.find((x) => x.url.includes("/crm_events?")).url).searchParams;
  assert.equal(crm.get("tipo"), "in.(whatsapp,email)");
  const msg = new URL(leituras.find((x) => x.url.includes("/mensagens?")).url).searchParams;
  assert.equal(msg.get("direcao"), "eq.entrada");
  assert.ok(!f.chamadas.some((x) => x.url.includes("/crm_leads?")), "sem novidade não coleta");
  assert.equal(JSON.parse(logs[0]).sem_novidade, true);
});

test("ciclo: com novidade chama o motor", async () => {
  for (const tabela of ["crm_events", "mensagens", "crm_respostas", "hub_aprendizado_propostas"]) {
    const f = fetchFalso({ ultimo: [{ criado_em: "2026-11-23T11:00:00Z" }], novidade: [tabela] });
    const chamar = chamarFalso();
    await executar({ argv: ["--org", "o1", "--gravar"], env: ENV, fetchFn: f, chamar, agora: AGORA, log: () => {} });
    assert.equal(chamar.pedidos.length, 1, tabela);
    assert.equal(corpoDoRegistro(f).p_ciclo.resumo.sem_novidade, undefined);
  }
});

test("ciclo: sem ciclo anterior o marco é o início da janela recente; --desde pula a checagem", async () => {
  const f = fetchFalso({ novidade: [] });
  const chamar = chamarFalso();
  await executar({ argv: ["--org", "o1", "--gravar"], env: ENV, fetchFn: f, chamar, agora: AGORA, log: () => {} });
  assert.equal(chamar.pedidos.length, 0);
  const c = corpoDoRegistro(f);
  assert.equal(c.p_ciclo.resumo.sem_novidade, true);
  assert.equal(c.p_ciclo.janela_inicio, "2026-11-20T13:00:00.000Z");
  const crm = new URL(f.chamadas.find((x) => x.url.includes("/crm_events?")).url).searchParams;
  assert.equal(crm.get("created_at"), "gt.2026-11-20T13:00:00.000Z");
  const comNovidade = chamarFalso();
  await executar({ argv: ["--org", "o1"], env: ENV, fetchFn: fetchFalso(), chamar: comNovidade, agora: AGORA, log: () => {} });
  assert.equal(comNovidade.pedidos.length, 1);
  const manual = chamarFalso();
  await executar({ argv: ["--org", "o1", "--desde", "2026-11-01"], env: ENV, fetchFn: fetchFalso({ ultimo: [{ criado_em: "2026-11-23T11:00:00Z" }], novidade: [] }), chamar: manual, agora: AGORA, log: () => {} });
  assert.equal(manual.pedidos.length, 1);
});

test("ciclo: grava o fim da coleta no resumo e usa esse fim como marco quando existe", async () => {
  const f = fetchFalso();
  await executar({ argv: ["--org", "o1", "--gravar"], env: ENV, fetchFn: f, chamar: chamarFalso(), agora: AGORA, log: () => {} });
  assert.equal(corpoDoRegistro(f).p_ciclo.resumo.coleta_fim, AGORA.toISOString());
  const sem = fetchFalso({ ultimo: [{ criado_em: "2026-11-23T11:00:00Z" }], novidade: [] });
  await executar({ argv: ["--org", "o1", "--gravar"], env: ENV, fetchFn: sem, chamar: chamarFalso(), agora: AGORA, log: () => {} });
  assert.equal(corpoDoRegistro(sem).p_ciclo.resumo.coleta_fim, AGORA.toISOString());
  const g = fetchFalso({ ultimo: [{ criado_em: "2026-11-23T11:05:00Z", coleta_fim: "2026-11-23T11:00:00.000Z" }], novidade: [] });
  await executar({ argv: ["--org", "o1"], env: ENV, fetchFn: g, chamar: chamarFalso(), agora: AGORA, log: () => {} });
  const q = new URL(g.chamadas.find((x) => x.url.includes("hub_aprendizado_ciclos")).url).searchParams;
  assert.match(q.get("select"), /coleta_fim:resumo->>coleta_fim/);
  const crm = new URL(g.chamadas.find((x) => x.url.includes("/crm_events?")).url).searchParams;
  assert.equal(crm.get("created_at"), "gt.2026-11-23T11:00:00.000Z");
});

test("ciclo: teto atingido não chama o motor e grava teto_atingido", async () => {
  const hoje = Array.from({ length: 3 }, (_, i) => ({ id: `c${i}` }));
  const f = fetchFalso({ hoje });
  const chamar = chamarFalso();
  await executar({ argv: ["--org", "o1", "--gravar", "--teto", "3"], env: ENV, fetchFn: f, chamar, agora: AGORA, log: () => {} });
  assert.equal(chamar.pedidos.length, 0);
  const c = corpoDoRegistro(f);
  assert.equal(c.p_ciclo.resumo.teto_atingido, true);
  assert.equal(c.p_ciclo.resumo.teto, 3);
  assert.deepEqual(c.p_propostas, []);
  const q = new URL(f.chamadas.find((x) => x.url.includes("modelo=not.is.null")).url).searchParams;
  assert.equal(q.get("org_id"), "eq.o1");
  assert.equal(q.get("criado_em"), "gte.2026-11-23T03:00:00.000Z");

  const f2 = fetchFalso({ hoje });
  const segue = chamarFalso();
  await executar({ argv: ["--org", "o1", "--gravar"], env: { ...ENV, APRENDIZADO_TETO_DIARIO: "4" }, fetchFn: f2, chamar: segue, agora: AGORA, log: () => {} });
  assert.equal(segue.pedidos.length, 1);
  assert.equal(corpoDoRegistro(f2).p_ciclo.resumo.teto, 4);
});

test("ciclo: o dia do teto é o de São Paulo", async () => {
  const f = fetchFalso();
  await executar({ argv: ["--org", "o1"], env: ENV, fetchFn: f, chamar: chamarFalso(), agora: new Date("2026-11-23T01:30:00Z"), log: () => {} });
  const q = new URL(f.chamadas.find((x) => x.url.includes("modelo=not.is.null")).url).searchParams;
  assert.equal(q.get("criado_em"), "gte.2026-11-22T03:00:00.000Z");
});

test("ciclo: --horas define a janela recente e o pedido separa o acumulado", async () => {
  const f = fetchFalso();
  const chamar = chamarFalso();
  await executar({ argv: ["--org", "o1", "--horas", "24", "--saida", join(mkdtempSync(join(tmpdir(), "h-")), "s.json")], env: ENV, fetchFn: f, chamar, agora: AGORA, log: () => {} });
  assert.match(chamar.pedidos[0].user, /"inicio": "2026-11-22T13:00:00.000Z"/);
  assert.match(chamar.pedidos[0].user, /ACUMULADO/);
  await assert.rejects(executar({ argv: ["--horas", "0"], env: ENV, fetchFn: f, chamar, agora: AGORA, log: () => {} }), /--horas/);
  await assert.rejects(executar({ argv: ["--teto", "x"], env: ENV, fetchFn: f, chamar, agora: AGORA, log: () => {} }), /--teto/);
});

const feature = (extra = {}) => proposta({
  tipo: "feature",
  chave: "feature:prazo-de-entrega",
  titulo: "Responder sobre prazo de entrega de site",
  antes: "",
  depois: "A Helena deveria saber responder sobre prazo de entrega de site: hoje passa ao Mateus em 9 de 40 conversas. Fica pronto quando a passagem por esse assunto cair abaixo de 3 por semana.",
  ...extra,
});

test("feature: chave feature:<slug>, antes vazio e sem preço passam; o esquema e o pedido a conhecem", () => {
  const r = validarPropostas({ propostas: [feature()] }, { persona: PERSONA, config: {} });
  assert.deepEqual(r.descartadas, []);
  assert.equal(r.validas[0].tipo, "feature");
  assert.equal(r.validas[0].chave, "feature:prazo-de-entrega");
  assert.ok(ESQUEMA.properties.propostas.items.properties.tipo.enum.includes("feature"));
  assert.match(montarPedido(coletaBase(), { persona: PERSONA }).system, /feature:<slug>/);
});

test("feature: chave inválida, antes preenchido, preço, frase pronta e dado pessoal são descartados", () => {
  const ctx = { persona: PERSONA, config: {} };
  const motivo = (p) => validarPropostas({ propostas: [p] }, ctx).descartadas[0]?.motivo;
  assert.equal(motivo(feature({ chave: "feature:Prazo De Entrega" })), "chave");
  assert.equal(motivo(feature({ chave: `feature:${"a".repeat(41)}` })), "chave");
  assert.equal(motivo(feature({ chave: "abordagem:prazo" })), "chave");
  assert.equal(motivo(feature({ antes: "algo" })), "antes");
  assert.equal(motivo(feature({ depois: "A Helena deveria informar o preço do site, R$ 3000, em 9 de 40 conversas." })), "preco");
  assert.equal(motivo(feature({ depois: "A Helena deveria explicar as formas de pagamento quando o lead pedir." })), "preco");
  assert.equal(motivo(feature({ titulo: "Falar o valor do site" })), "preco");
  assert.equal(motivo(feature({ depois: 'Responder: "Oi, o prazo do site é de duas semanas depois do briefing."' })), "frase_pronta");
  assert.equal(motivo(feature({ depois: "Avisar o responsável pelo e-mail fulano@x.com sobre o prazo de entrega." })), "dado_pessoal");
});
