import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { criarLeitor, coletar } from "./coletar.mjs";
import { analisar, escolherMotor, paraRegistro, semSegredo } from "./analisar.mjs";

const HORA = 60 * 60 * 1000;
const SEMANA = 7 * 24 * HORA;
const FUSO = "America/Sao_Paulo";
const TETO_PADRAO = 10;
const NOVIDADES = [
  ["crm_events", "created_at", "tipo=in.(whatsapp,email)&"],
  ["mensagens", "criado_em", "direcao=eq.entrada&"],
  ["crm_respostas", "criado_em", ""],
  ["hub_aprendizado_propostas", "decidido_em", ""],
];
const PERSONA = "persona:helena";
const MAX_BASE = 20000;

function lerOpcoes(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      org: { type: "string" },
      semanas: { type: "string" },
      horas: { type: "string" },
      teto: { type: "string" },
      desde: { type: "string" },
      persona: { type: "string" },
      saida: { type: "string" },
      gravar: { type: "boolean", default: false },
    },
    strict: true,
  });
  return values;
}

function inteiro(valor, padrao, min, max, nome) {
  const n = valor === undefined || valor === "" ? padrao : Number(valor);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${nome} espera um inteiro de ${min} a ${max}`);
  return n;
}

function janelas(op, agora) {
  const fim = new Date(agora);
  const semanas = inteiro(op.semanas, 4, 1, 52, "--semanas");
  const acumulado = new Date(fim.getTime() - semanas * SEMANA);
  if (op.desde) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(op.desde)) throw new Error("--desde espera AAAA-MM-DD");
    const inicio = new Date(`${op.desde}T00:00:00Z`);
    if (Number.isNaN(inicio.getTime()) || inicio >= fim) throw new Error("--desde inválido");
    return { inicio, fim, acumulado };
  }
  const horas = inteiro(op.horas, 72, 1, 24 * 7 * 52, "--horas");
  return { inicio: new Date(fim.getTime() - horas * HORA), fim, acumulado };
}

export function inicioDoDia(agora, fuso = FUSO) {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit", timeZoneName: "longOffset" })
      .formatToParts(agora)
      .map((p) => [p.type, p.value]),
  );
  const desvio = partes.timeZoneName === "GMT" ? "+00:00" : partes.timeZoneName.replace("GMT", "");
  return new Date(`${partes.year}-${partes.month}-${partes.day}T00:00:00${desvio}`);
}

async function ultimoCiclo(leitor, org) {
  const [c] = await leitor.ler("hub_aprendizado_ciclos", `org_id=eq.${org}&resumo->>teto_atingido=is.null&order=criado_em.desc&limit=1&select=criado_em,coleta_fim:resumo->>coleta_fim`);
  const marco = c?.coleta_fim || c?.criado_em;
  const d = marco ? new Date(marco) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

async function houveNovidade(leitor, org, desde) {
  const marco = desde.toISOString();
  for (const [tabela, coluna, filtro] of NOVIDADES) {
    const linhas = await leitor.ler(tabela, `org_id=eq.${org}&${filtro}${coluna}=gt.${marco}&select=${coluna}&limit=1`);
    if (linhas.length) return true;
  }
  return false;
}

async function ciclosComClaudeHoje(leitor, org, agora, teto) {
  const desde = inicioDoDia(agora).toISOString();
  const linhas = await leitor.ler("hub_aprendizado_ciclos", `org_id=eq.${org}&modelo=not.is.null&criado_em=gte.${desde}&select=id&limit=${Math.max(teto, 1)}`);
  return linhas.length;
}

async function registrar({ url, chave, fetchFn, org, ciclo, propostas }) {
  const r = await fetchFn(`${url}/rest/v1/rpc/hub_aprendizado_registrar`, {
    method: "POST",
    headers: { apikey: chave, authorization: `Bearer ${chave}`, "content-type": "application/json" },
    body: JSON.stringify({ p_org: org, p_ciclo: ciclo, p_propostas: propostas }),
  });
  if (r.status < 200 || r.status >= 300) {
    const corpo = await r.json().catch(() => null);
    const causa = [corpo?.code, corpo?.message].filter((x) => typeof x === "string" && x).join(" ");
    throw new Error(`registrar: HTTP ${r.status}${causa ? ` ${causa}` : ""}`);
  }
  return r.json();
}

export async function executar({ argv = process.argv.slice(2), env = process.env, fetchFn = fetch, chamar, agora = new Date(), log = console.log, lerArquivo = (p) => readFileSync(p, "utf8") } = {}) {
  const op = lerOpcoes(argv);
  if (op.persona && !op.org) throw new Error("--persona exige --org: a ficha de uma org não vai para as outras");
  const url = env.CRM_SUPABASE_URL;
  const chave = env.CRM_SUPABASE_SERVICE_KEY;
  if (!url || !chave) throw new Error("defina CRM_SUPABASE_URL e CRM_SUPABASE_SERVICE_KEY");
  const segredos = [chave, env.ANTHROPIC_API_KEY].filter(Boolean);
  const { inicio, fim, acumulado } = janelas(op, agora);
  const teto = inteiro(op.teto ?? env.APRENDIZADO_TETO_DIARIO, TETO_PADRAO, 0, 100, "--teto");
  const leitor = criarLeitor({ url, chave, fetchFn });
  const personaArquivo = op.persona ? lerArquivo(op.persona) : null;
  if (personaArquivo != null && [...personaArquivo].length > MAX_BASE) throw new Error(`--persona passa de ${MAX_BASE} caracteres`);

  const orgs = op.org ? [op.org] : (await leitor.ler("orgs", "select=id&order=id")).map((o) => o.id);
  let motor = null;
  const resultados = [];
  const falhas = [];

  for (const org of orgs) {
    try {
      const pular = async (motivo, janelaInicio) => {
        const resumo = { [motivo]: true, propostas: 0, teto, coleta_fim: fim.toISOString() };
        if (op.gravar) {
          await registrar({
            url, chave, fetchFn, org,
            ciclo: { janela_inicio: janelaInicio.toISOString(), janela_fim: fim.toISOString(), resumo, modelo: null, tokens_entrada: 0, tokens_saida: 0, custo_usd: 0 },
            propostas: [],
          });
        }
        resultados.push({ org, [motivo]: true, propostas: [] });
        log(JSON.stringify({ org, janela: { inicio: janelaInicio.toISOString(), fim: fim.toISOString() }, [motivo]: true }));
      };
      if (!op.desde) {
        const marco = (await ultimoCiclo(leitor, org)) ?? inicio;
        if (!(await houveNovidade(leitor, org, marco))) {
          await pular("sem_novidade", marco);
          continue;
        }
      }
      if ((await ciclosComClaudeHoje(leitor, org, agora, teto)) >= teto) {
        await pular("teto_atingido", inicio);
        continue;
      }
      const coleta = await coletar({ leitor, org, inicio, fim, acumulado });
      const config = Object.fromEntries((coleta.configAtiva ?? []).map((c) => [c.chave, c.conteudo]));
      const persona = Object.hasOwn(config, PERSONA) ? config[PERSONA] : personaArquivo;
      let chamarOrg = chamar;
      if (!chamarOrg && !coleta.vazio) {
        motor ??= await escolherMotor(env);
        chamarOrg = motor.chamar;
      }
      const r = await analisar({ coleta, persona, chamar: chamarOrg, config });
      const base = Object.hasOwn(config, PERSONA) ? null : personaArquivo;
      const propostas = paraRegistro(r.propostas, { base });
      if (op.gravar) {
        await registrar({
          url,
          chave,
          fetchFn,
          org,
          ciclo: {
            janela_inicio: coleta.janela.inicio,
            janela_fim: coleta.janela.fim,
            resumo: { vazio: coleta.vazio, contatos: coleta.contatos, propostas: propostas.length, descartadas: r.descartadas, teto, coleta_fim: coleta.janela.fim },
            modelo: r.modelo,
            tokens_entrada: r.uso.entrada,
            tokens_saida: r.uso.saida,
            custo_usd: r.custo,
          },
          propostas,
        });
      }
      resultados.push({ org, janela: coleta.janela, vazio: coleta.vazio, propostas, descartadas: r.descartadas, uso: r.uso, modelo: r.modelo, custo: r.custo });
      log(JSON.stringify({ org, janela: coleta.janela, vazio: coleta.vazio, propostas: propostas.length, descartadas: r.descartadas.length, tokens: r.uso, custo: r.custo }));
    } catch (e) {
      const motivo = semSegredo(e?.message, segredos);
      falhas.push(`${org}: ${motivo}`);
      log(JSON.stringify({ org, erro: motivo }));
    }
  }

  if (op.saida) writeFileSync(op.saida, JSON.stringify(resultados, null, 2));
  if (falhas.length) throw new Error(`ciclo falhou em ${falhas.length} org(s): ${falhas.join("; ")}`);
  return resultados;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  executar().catch((e) => {
    console.error(semSegredo(e?.message, [process.env.CRM_SUPABASE_SERVICE_KEY, process.env.ANTHROPIC_API_KEY].filter(Boolean)));
    process.exitCode = 1;
  });
}
