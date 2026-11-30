// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { validarRetornoSemSite } from "./validar-direcao-sem-site.rota";
import { EXEMPLOS_SEM_SITE, faixaDoExemplo, pecasDoExemplo } from "./exemplos-sem-site";
import { MAX_TENTATIVAS } from "./revisao-sem-site";
import { MINUTOS_PEDIDO_ORFAO } from "@/lib/agentes/fila-nucleo";
import { pranchetaSemSite, type EntradaSemSite } from "./sem-site.daemon";

const CSS = readFileSync(resolve(__dirname, "../../app/p/[token]/_pacote/pacote.css"), "utf8");
const [TATTOO] = EXEMPLOS_SEM_SITE;
const entrada = (): EntradaSemSite => ({ pecas: pecasDoExemplo(TATTOO, false), nome: TATTOO.lead.nome, segmento: TATTOO.lead.segmento, bio: TATTOO.lead.bio, faixa: faixaDoExemplo(TATTOO), tentativa: 1 });
const direcao = (mudanca: Record<string, unknown> = {}) => JSON.stringify({ ...TATTOO.direcao, ...mudanca });
const tudoOk = JSON.stringify({ layout: { ok: true, motivo: "hierarquia clara" }, fidelidade: { ok: true, motivo: "só o que a bio diz" } });
const revisaoReprova = JSON.stringify({ layout: { ok: false, motivo: "título some no fundo" }, fidelidade: { ok: true, motivo: "ok" } });
const ehPedidoDeDirecao = (p: string) => p.includes("Defina a direção de design");

/** A IA falsa: cada tipo de pedido (direção ou revisão) tem a sua fila de respostas; a última se repete. */
function iaFalsa(direcoes: (string | Error)[], revisoes: string[] = [tudoOk]) {
  const d = [...direcoes], r = [...revisoes];
  const prompts: string[] = [];
  const ia = vi.fn(async (p: string) => {
    prompts.push(p);
    const fila = ehPedidoDeDirecao(p) ? d : r;
    const x = fila.length > 1 ? fila.shift()! : fila[0];
    if (x instanceof Error) throw x;
    return x;
  });
  return { ia, prompts };
}

describe("pranchetaSemSite: o laço do daemon", () => {
  it("aprova na 1ª: 2 chamadas de IA, as peças saem com a direção e a ROTA as aceita", async () => {
    const { ia } = iaFalsa([direcao()]);
    const r = await pranchetaSemSite(entrada(), { ia, css: CSS });
    expect(r).toMatchObject({ estado: "aprovado", tentativas: 1, chamadasIa: 2 });
    if (r.estado !== "aprovado") return;
    expect(r.pecas.direcao).toMatchObject({ origem: "prancheta", apresentacao: TATTOO.direcao.apresentacao });
    const e = entrada();
    expect(validarRetornoSemSite(e.pecas, r.pecas, { segmento: e.segmento, leitura: { nome: e.nome, bio: e.bio } }).ok).toBe(true);
  });

  it("aprova só na 3ª: JSON inválido, depois trava violada, depois certo; cada correção leva os motivos exatos da anterior", async () => {
    const { ia, prompts } = iaFalsa(["não consegui", direcao({ apresentacao: "Estúdio de tatuagem há dez anos." }), direcao()]);
    const r = await pranchetaSemSite(entrada(), { ia, css: CSS });
    expect(r).toMatchObject({ estado: "aprovado", tentativas: 3 });
    const pedidos = prompts.filter(ehPedidoDeDirecao);
    expect(pedidos).toHaveLength(3);
    expect(pedidos[0]).not.toContain("reprovada na revisão");
    expect(pedidos[1]).toContain("a resposta da IA não trouxe um JSON válido");
    expect(pedidos[2]).toContain("cita número, em dígito ou por extenso");
    // 2 de direção para as falhas sem revisão (1ª e 2ª não chegam à revisão) + 1 de direção e 1 de revisão na 3ª
    expect(r.chamadasIa).toBe(4);
  });

  it("erro de IA (lançar) conta como tentativa, e a seguinte recebe o motivo", async () => {
    const { ia, prompts } = iaFalsa([new Error("claude -p morreu"), direcao()]);
    const r = await pranchetaSemSite(entrada(), { ia, css: CSS });
    expect(r).toMatchObject({ estado: "aprovado", tentativas: 2 });
    expect(prompts.filter(ehPedidoDeDirecao)[1]).toContain("a IA falhou: Error: claude -p morreu");
  });

  it("reprovação da revisão leva o motivo da revisora à próxima direção", async () => {
    const { ia, prompts } = iaFalsa([direcao()], [revisaoReprova, tudoOk]);
    const r = await pranchetaSemSite(entrada(), { ia, css: CSS });
    expect(r).toMatchObject({ estado: "aprovado", tentativas: 2 });
    expect(prompts.filter(ehPedidoDeDirecao)[1]).toContain("layout: título some no fundo");
  });

  it("esgota as 3 e devolve `refazer` com o motivo: no máximo 6 chamadas de IA, nenhuma peça, nenhum visual", async () => {
    const { ia } = iaFalsa([direcao()], [revisaoReprova]);
    const r = await pranchetaSemSite(entrada(), { ia, css: CSS });
    expect(r).toMatchObject({ estado: "refazer", tentativas: MAX_TENTATIVAS, chamadasIa: 6 });
    expect(r).not.toHaveProperty("pecas");
    expect(r.motivo).toContain("título some no fundo");
    expect(ia.mock.calls.length).toBeLessThanOrEqual(6);
  });

  it("a IA fora do ar o tempo todo: `refazer` (3 chamadas, só de direção), sem exceção", async () => {
    const { ia } = iaFalsa([new Error("sem rede")]);
    const r = await pranchetaSemSite(entrada(), { ia, css: CSS });
    expect(r).toMatchObject({ estado: "refazer", tentativas: 3, chamadasIa: 3 });
    expect(r.motivo).toContain("a IA falhou");
  });

  it("o pedido da IA carrega a bio e o nome, nunca telefone nem e-mail; a bio não vai à página", async () => {
    const { ia, prompts } = iaFalsa([direcao()]);
    const r = await pranchetaSemSite(entrada(), { ia, css: CSS });
    expect(prompts[0]).toContain(TATTOO.lead.bio.slice(0, 40));
    if (r.estado === "aprovado") expect(JSON.stringify(r.pecas)).not.toContain(TATTOO.lead.bio);
  });

  it("a bio com telefone, e-mail e URL é mascarada ANTES de qualquer prompt (nem a IA nem a revisora a veem)", async () => {
    const { ia, prompts } = iaFalsa([direcao()]);
    const e = entrada();
    await pranchetaSemSite({ ...e, bio: `${e.bio} WhatsApp: 48 99999 / 0000 ou ４８ ９９９９９ ou oi@estudio-exemplo.test ou https://estudio-exemplo.test/agenda` }, { ia, css: CSS });
    expect(prompts.length).toBeGreaterThan(1);
    for (const p of prompts) {
      expect(p).not.toMatch(/99999|0000|oi@|estudio-exemplo\.test/);
    }
    expect(prompts[0]).toContain("¦");
  });

  it("o registro da tentativa (`antes`) vai antes de cada chamada de IA; se falha, nenhuma IA roda", async () => {
    const { ia } = iaFalsa([direcao({ apresentacao: "Estúdio de tatuagem há dez anos." }), direcao()]);
    const registros: number[] = [];
    const r = await pranchetaSemSite(entrada(), { ia, css: CSS, antes: async (n) => { registros.push(n); } });
    expect(registros).toEqual([1, 2]);
    expect(r).toMatchObject({ estado: "aprovado", tentativas: 2 });
    const { ia: ia2 } = iaFalsa([direcao()]);
    await expect(pranchetaSemSite(entrada(), { ia: ia2, css: CSS, antes: async () => { throw new Error("sem banco"); } })).rejects.toMatchObject({ name: "RegistroDaTentativaFalhou" });
    expect(ia2).not.toHaveBeenCalled();
  });

  it("entrada sem as peças do lead sem site é erro de quem chama (o runner o transforma em `refazer`)", async () => {
    await expect(pranchetaSemSite({ ...entrada(), pecas: { x: 1 } as never }, { ia: async () => "{}", css: CSS })).rejects.toThrow("peças do lead sem site");
  });
});

describe("o tempo do laço cabe no teto do pedido órfão", () => {
  it("6 chamadas de até 90 s (o timeout de `iaPelaAssinatura`) ficam abaixo dos minutos de órfão", () => {
    const fonte = readFileSync(resolve(__dirname, "revisao-site-assinatura.servidor.ts"), "utf8");
    const ms = Number(/timeout:\s*([\d_]+)/.exec(fonte)?.[1].replace(/_/g, ""));
    expect(ms).toBeGreaterThan(0);
    expect(2 * MAX_TENTATIVAS * ms).toBeLessThan(MINUTOS_PEDIDO_ORFAO * 60_000);
  });
});
