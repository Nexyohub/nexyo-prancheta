// Mede o N certo de PRANCHETA_PARALELO nesta assinatura: para N = 1..4, roda K chamadas curtas de `claude -p` com no
// máximo N ao mesmo tempo e anota o tempo total, o tempo médio por chamada e quantas bateram no limite (429, "rate
// limit", "usage limit"). NÃO roda sozinho (nem no daemon, nem nos testes): só à mão, com `--rodar`, porque gasta a cota.
//
//   node agentes/medir-paralelo.mjs --rodar [--k 8] [--ate 4] [--modelo claude-sonnet-5-5]
//
// Assinatura, nunca a API: ANTHROPIC_API_KEY sai do ambiente do `claude`.

import { execFile } from "node:child_process";
import { criarControle, ehLimite, rodarEmParalelo } from "./paralelo.mjs";

const PEDIDO_CURTO = "Responda só com a palavra ok.";

function argumento(nome, padrao) {
  const i = process.argv.indexOf(`--${nome}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : padrao;
}

/** Uma chamada curta de `claude -p` (sem ferramentas). Rejeita com o texto da falha, como a IA da Prancheta. */
export function chamadaCurta({ modelo, claudeBin = "claude", timeoutMs = 90_000 }) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    delete env.ANTHROPIC_API_KEY;
    const filho = execFile(claudeBin, ["-p", "--model", modelo, "--output-format", "json", "--tools", ""], { env, timeout: timeoutMs, maxBuffer: 1024 * 1024 }, (erro, saida) => {
      if (erro) return reject(new Error(`${erro.message} ${String(saida ?? "").slice(0, 300)}`));
      try {
        const r = JSON.parse(saida);
        if (r.is_error || typeof r.result !== "string") return reject(new Error(`resposta sem texto: ${String(r.result ?? "").slice(0, 300)}`));
        resolve(r.result);
      } catch {
        resolve(saida);
      }
    });
    filho.stdin?.end(PEDIDO_CURTO);
  });
}

/** Mede um N: K chamadas com no máximo N juntas. `chamar` é injetável (teste à mão com IA falsa). */
export async function medirUmN({ n, k, chamar }) {
  const controle = criarControle({ n });
  const inicio = Date.now();
  const resultados = await rodarEmParalelo(Array.from({ length: k }, (_, i) => i), controle, async () => {
    const t0 = Date.now();
    await chamar();
    return Date.now() - t0;
  });
  const ok = resultados.filter((r) => r.ok).map((r) => r.valor);
  const limites = resultados.filter((r) => !r.ok && ehLimite(r.erro)).length;
  const outrosErros = resultados.filter((r) => !r.ok && !ehLimite(r.erro)).length;
  return {
    n, k,
    totalS: Math.round((Date.now() - inicio) / 100) / 10,
    mediaS: ok.length ? Math.round(ok.reduce((a, b) => a + b, 0) / ok.length / 100) / 10 : null,
    ok: ok.length, limites, outrosErros,
  };
}

async function principal() {
  if (!process.argv.includes("--rodar")) {
    console.log("Gasta a cota da assinatura. Para medir, rode: node agentes/medir-paralelo.mjs --rodar [--k 8] [--ate 4]");
    return;
  }
  const k = Math.max(1, Number.parseInt(argumento("k", "8"), 10) || 8);
  const ate = Math.min(4, Math.max(1, Number.parseInt(argumento("ate", "4"), 10) || 4));
  const modelo = argumento("modelo", "claude-sonnet-5-5");
  const linhas = [];
  for (let n = 1; n <= ate; n++) {
    const r = await medirUmN({ n, k, chamar: () => chamadaCurta({ modelo }) });
    linhas.push(r);
    console.log(`N=${r.n}: ${r.ok}/${r.k} ok, ${r.limites} no limite, ${r.outrosErros} outros erros; total ${r.totalS} s, média ${r.mediaS ?? "-"} s por chamada`);
    if (r.limites > 0) { console.log("Bateu no limite: N acima deste não vale a pena nesta assinatura."); break; }
  }
  const bom = linhas.filter((l) => l.limites === 0 && l.outrosErros === 0).sort((a, b) => a.totalS - b.totalS)[0];
  console.log(bom ? `Sugestão: PRANCHETA_PARALELO=${bom.n}` : "Sem N limpo: fique em PRANCHETA_PARALELO=1.");
}

if (import.meta.url === `file://${process.argv[1]}`) principal();
