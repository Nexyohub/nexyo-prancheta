import { execFile } from "node:child_process";

// Só o daemon do Mac importa este arquivo e injeta o resultado em `deps.ia` de `revisao-site.ts`. A VPS e o Worker nunca chamam a IA de revisão.

/**
 * A IA padrão: `claude -p` na assinatura do usuário (login do Keychain), a mesma via do daemon dos agentes (`agentes/lib.mjs`).
 * `ANTHROPIC_API_KEY` não é exigida; é removida do ambiente para o `claude` não cair na API paga.
 * `--tools ""`: sem ferramenta nenhuma. O pedido leva nome e URL de concorrente (dado de terceiro); a IA só responde texto.
 */
export const iaPelaAssinatura = (prompt: string): Promise<string> =>
  new Promise((resolve, reject) => {
    const env = { ...process.env };
    delete env.ANTHROPIC_API_KEY;
    // a chave do ScrapeCreators é só do enriquecimento do perfil: o `claude -p` não a recebe (revisão da Sonnet, B2)
    delete env.SCRAPECREATORS_API_KEY;
    delete env.SCRAPECREATORS_ENV_ARQ;
    const filho = execFile("claude", ["-p", "--model", "claude-sonnet-5-5", "--output-format", "json", "--tools", ""], { env, timeout: 90_000, maxBuffer: 4 * 1024 * 1024 }, (erro, saida) => {
      // O texto da falha vai na mensagem: é por ele que o daemon reconhece o limite da assinatura (agentes/paralelo.mjs).
      const resumo = (t: unknown) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
      if (erro) return reject(new Error(`${resumo(erro.message)} ${resumo(saida)}`.trim()));
      try {
        const r = JSON.parse(saida) as { result?: unknown; is_error?: unknown };
        if (r.is_error || typeof r.result !== "string") return reject(new Error(`resposta sem texto: ${resumo(r.result)}`));
        resolve(r.result);
      } catch {
        resolve(saida);
      }
    });
    filho.stdin?.end(prompt);
  });
