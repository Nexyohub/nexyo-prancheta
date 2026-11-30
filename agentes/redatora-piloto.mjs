// A Helena escreve a primeira mensagem do piloto pela ASSINATURA, no Mac (decisão do dono, 24/11: "mensagem deve ser feita
// pela agente de atendimento"), SEM API de reserva (coordenação, 24/11: o teto de US$70 é só da revisora). Mesmo caminho da
// revisora (revisora-piloto.mjs): o ciclo deixa o pedido no banco, o daemon pega (/api/hub/agente/daemon/redacoes), roda
// `claude -p` sem ferramenta nenhuma, isolado, e devolve o texto cru e o consumo (/api/hub/agente/daemon/redacao). Quem lê a
// marca <mensagem> e passa a régua é o ciclo (lib/piloto/redatora.ts), na rodada seguinte; reprovou, ele pede a correção.
import { rodarClaudeDaRevisora } from "./revisora-piloto.mjs";
import { lerResultado } from "./lib.mjs";

/** A Helena: Opus 5.5 (o mesmo modelo do atendimento), diferente da revisora (Sonnet 5.5), que julga o mesmo texto. */
export const MODELO_DA_HELENA = "claude-opus-5-5";
const HELENA_MS = 15_000;
const HELENA_TETO_MS = 300_000;
const ESGOTADA = /usage limit|limit reached|rate limit|limite de uso|quota|out of (?:extra )?usage|weekly limit/i;

/** O corpo que volta ao Hub: o texto cru e o consumo, ou a falha (`esgotada` = limite da assinatura, não gasta tentativa). */
export function corpoDaRedacao(r) {
  const res = r.codigo === -1 ? null : lerResultado(r.saida, { escolha: { modelo: MODELO_DA_HELENA, esforco: null } });
  const uso = res?.uso ?? null;
  const consumo = { modelo: MODELO_DA_HELENA, tokensEntrada: uso?.tokensEntrada ?? null, tokensSaida: uso?.tokensSaida ?? null, custoUsd: uso?.custoUsd ?? null };
  if (r.codigo === 0 && res && !res.erro && res.texto?.trim()) return { resultado: res.texto.slice(0, 20_000), ...consumo };
  return { causa: ESGOTADA.test(`${res?.texto ?? ""}\n${r.erro ?? ""}`) ? "esgotada" : "falhou", ...consumo };
}

/** Uma rodada: pega um pedido, roda a Helena, devolve. Nada do pedido (dados do lead) vai para o log. */
export async function processarRedatora({ hub, log, env, claudeBin, rodar = rodarClaudeDaRevisora }) {
  const itens = await hub.redacoes();
  for (const it of itens) {
    let corpo;
    try {
      const r = await rodar({ sistema: it.sistema, pedido: it.pedido, env, claudeBin, modelo: MODELO_DA_HELENA });
      corpo = corpoDaRedacao(r);
      if ("causa" in corpo) log(`helena ${it.id}: ${corpo.causa} codigo=${r.codigo}${r.estourou ? " (tempo esgotado)" : ""}`);
    } catch (e) {
      corpo = { causa: "falhou", modelo: MODELO_DA_HELENA, tokensEntrada: null, tokensSaida: null, custoUsd: null };
      log(`helena ${it.id}: erro ${String(e?.message ?? e).slice(0, 150)}`);
    }
    const g = await hub.redacao(it.id, corpo).catch(() => ({ status: 0 }));
    log(`helena ${it.id}: ${"causa" in corpo ? corpo.causa : "texto"} devolvido (HTTP ${g.status})`);
  }
  return itens.length;
}

/** O laço da Helena com recuo: 15 s no normal, dobra até 5 min com o Hub fora ou a migração ausente. */
export function criarLacoDaRedatora({ hub, log, env, claudeBin, rodar, baseMs = HELENA_MS, tetoMs = HELENA_TETO_MS }) {
  let falhas = 0;
  return async function rodada() {
    try {
      const n = await processarRedatora({ hub, log, env, claudeBin, rodar });
      if (falhas > 0) log(`helena voltou depois de ${falhas} falha(s) seguida(s)`);
      falhas = 0;
      return n > 0 ? 0 : baseMs;
    } catch (e) {
      falhas++;
      if (falhas === 1) log(`helena falhou, recuando até ${Math.round(tetoMs / 60_000)} min: ${String(e?.message ?? e).slice(0, 150)}`);
      return Math.min(tetoMs, baseMs * 2 ** falhas);
    }
  };
}
