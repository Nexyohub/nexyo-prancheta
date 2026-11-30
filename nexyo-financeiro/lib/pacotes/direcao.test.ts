import { describe, expect, it } from "vitest";
import DIRECAO from "./direcao-prancheta.json";
import { tomDoNicho } from "./site-proposto";
import { ESTILO_PADRAO, LIMITES_DA_DIRECAO, direcaoDoNicho, validarDirecaoDoNicho, validarEstilo, type DirecaoDoNicho } from "./direcao";

const ESTILO = { ritmo: "alternado", acento: "ametista", heroi: "dividido", densidade: "arejada", entrada: "secoes", prova: "destaque" } as const;
const VALIDA: DirecaoDoNicho & { motivo: string } = {
  ordem: ["sobre", "depoimentos", "cidade", "servicos"], servicos: "O que oferecemos", sobre: "A empresa", tom: "ametista", plataforma: "checkout",
  estilo: { ...ESTILO }, motivo: "teste",
};

describe("validarDirecaoDoNicho: a Prancheta só escolhe dentro dos limites", () => {
  it("aceita a entrada dentro dos limites e descarta o motivo (não vai para a página)", () => {
    expect(validarDirecaoDoNicho(VALIDA)).toEqual({ ordem: VALIDA.ordem, servicos: VALIDA.servicos, sobre: VALIDA.sobre, tom: "ametista", plataforma: "checkout", estilo: ESTILO });
  });

  it("sem estilo, a entrada vale com o estilo padrão (o visual de antes das alavancas)", () => {
    const { estilo: _fora, ...semEstilo } = VALIDA;
    expect(validarDirecaoDoNicho(semEstilo)?.estilo).toEqual(ESTILO_PADRAO);
    expect(ESTILO_PADRAO).toEqual({ ritmo: "claro", acento: "neutro", heroi: "painel", densidade: "padrao", entrada: "heroi", prova: "lista" });
  });

  it("estilo: uma cor de acento por peça (neutro, a do tom, ou livre só com o tom petróleo)", () => {
    expect(validarEstilo({ acento: "laranja" }, "petroleo")?.acento).toBe("laranja");
    expect(validarEstilo({ acento: "neutro" }, "pinho")?.acento).toBe("neutro");
    expect(validarEstilo({ acento: "pinho" }, "pinho")?.acento).toBe("pinho");
    expect(validarEstilo({ acento: "laranja" }, "pinho")).toBeNull();
  });

  it("recusa a entrada inteira quando um campo sai dos limites", () => {
    const ruins: unknown[] = [
      null, "x", [],
      { ...VALIDA, ordem: ["hero", "sobre", "depoimentos", "cidade"] },
      { ...VALIDA, ordem: ["sobre", "sobre", "cidade", "servicos"] },
      { ...VALIDA, ordem: ["sobre", "cidade", "servicos"] },
      { ...VALIDA, servicos: "Nossos serviços incríveis" },
      { ...VALIDA, sobre: "Ligue (47) 99999-0000" },
      { ...VALIDA, tom: "vermelho" },
      { ...VALIDA, plataforma: "assinatura" },
      { ...VALIDA, motivo: "x".repeat(LIMITES_DA_DIRECAO.motivoMax + 1) },
      { ...VALIDA, cor: "#ff0000" },
      { ...VALIDA, estilo: "escuro" },
      { ...VALIDA, estilo: { ...ESTILO, ritmo: "escuro" } },
      { ...VALIDA, estilo: { ...ESTILO, heroi: "video" } },
      { ...VALIDA, estilo: { ...ESTILO, densidade: 3 } },
      { ...VALIDA, estilo: { ...ESTILO, entrada: "parallax" } },
      { ...VALIDA, estilo: { ...ESTILO, prova: "logos-de-clientes" } },
      { ...VALIDA, estilo: { ...ESTILO, acento: "#ff6600" } },
      { ...VALIDA, estilo: { ...ESTILO, acento: "laranja" } },
      { ...VALIDA, estilo: { ...ESTILO, fonte: "Comic Sans" } },
    ];
    for (const r of ruins) expect(validarDirecaoDoNicho(r), JSON.stringify(r)?.slice(0, 80)).toBeNull();
  });

  it("direcaoDoNicho: versão errada, nicho desconhecido ou ausente = null (régua do código)", () => {
    expect(direcaoDoNicho("construtoras", { versao: 2, nichos: { construtoras: VALIDA } })).toBeNull();
    expect(direcaoDoNicho("padaria", { versao: 1, nichos: { padaria: VALIDA } })).toBeNull();
    expect(direcaoDoNicho("construtoras", { versao: 1, nichos: {} })).toBeNull();
    expect(direcaoDoNicho("__proto__", { versao: 1, nichos: {} })).toBeNull();
    expect(direcaoDoNicho("construtoras", { versao: 1, nichos: { construtoras: VALIDA } })).toMatchObject({ tom: "ametista" });
  });
});

describe("o arquivo da Prancheta versionado", () => {
  it("tem direção válida para TODO nicho da régua (senão a produção cairia calada no código)", () => {
    for (const n of LIMITES_DA_DIRECAO.nichos) expect(direcaoDoNicho(n), n).not.toBeNull();
    expect(DIRECAO).toMatchObject({ versao: 1, autor: "prancheta", modelo: "opus" });
  });

  it("advocacia e comércio saem do estilo padrão (a Prancheta escolhe, não copia o código)", () => {
    for (const n of ["advocacia", "comercio"]) expect(direcaoDoNicho(n)?.estilo, n).not.toEqual(ESTILO_PADRAO);
  });

  it("os limites cobrem o tom de todo nicho (a página e a direção falam a mesma língua)", () => {
    for (const n of LIMITES_DA_DIRECAO.nichos) expect(LIMITES_DA_DIRECAO.tons, n).toContain(tomDoNicho(n));
  });
});
