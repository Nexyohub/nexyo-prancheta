import { describe, expect, it } from "vitest";
import { citaPreco, semMedicaoDoDiagnostico } from "@/lib/fluxo/negocio";
import { validarEscrito } from "./escrito";
import { ESCRITO_OK } from "./escrito.exemplos-de-teste";
import { montarMaterial } from "./material";

/**
 * 25/11, pacotes 7f42762d e 2b719e33: a régua de medição do diagnóstico, "(contamos como problema a partir de 3)",
 * reprovava a evidência inteira como preço nas travas da Prancheta ("a partir de 9" é preço). A revisora já tirava
 * SÓ essa frase exata antes de conferir; as travas passam a usar a mesma função.
 */
const EVIDENCIA = "36 imagens são chamadas pelo código que o site nos entregou sem dizer a largura e a altura delas (contamos como problema a partir de 10)";

describe("régua de medição do diagnóstico não é preço", () => {
  it("a evidência do medidor passa", () => {
    expect(citaPreco(semMedicaoDoDiagnostico(EVIDENCIA))).toBe(false);
  });
  it("preço continua preço, dentro ou fora do parêntese", () => {
    for (const t of ["pacote a partir de 3 mil", "(contamos como problema a partir de R$ 300)", "(contamos como problema a partir de 3) e custa a partir de 99", "(contamos como problema a partir de 300)", "(contamos como problema a partir de 99)"]) {
      expect(citaPreco(semMedicaoDoDiagnostico(t)), t).toBe(true);
    }
  });

  it("nas travas: diagnóstico e resumo com a evidência do medidor passam; com preço de verdade, reprovam", () => {
    const FONTE = "https://www.marmoraria-exemplo.com.br";
    const material = (evidencia: string) => montarMaterial({
      lead: { nome: "Marmoraria Exemplo", segmento: "construtoras", cidade: "Joinville", uf: "SC", bio: "Bancadas e pias sob medida em granito há 12 anos.", site_url: "marmoraria-exemplo.com.br", site_tipo: "proprio" },
      siteDoLead: { fonte: FONTE, secoes: [{ titulo: "Nossos serviços", paragrafos: ["Atendemos obras residenciais e comerciais."], itens: ["Bancadas de cozinha", "Pias de banheiro", "Escadas em mármore"] }, { titulo: "Clientes", paragrafos: ["“Serviço impecável, entregaram no prazo.” — Ana Souza"], itens: [] }] },
      necessidades: [{ tipo: "site_falha", titulo: "Imagens chamadas sem o tamanho declarado", evidencia, fonte: FONTE, gravidade: 1 }, { tipo: "site_falha", titulo: "Site lento no celular", evidencia: "a página levou 8 segundos para abrir", fonte: FONTE, gravidade: 2 }],
      concorrentes: [{ nome: "Pedras do Vale", url: "https://pedrasdovale.com.br" }],
    });
    const escrito = (evidencia: string) => {
      const c = structuredClone(ESCRITO_OK);
      c.proposta.diagnostico.push({ titulo: "Imagens chamadas sem o tamanho declarado", evidencia, fonte: FONTE });
      return c;
    };
    const ok = validarEscrito(escrito(EVIDENCIA), material(EVIDENCIA));
    expect(ok.ok ? "" : ok.motivos.join(" | ")).not.toMatch(/preço/);
    const comPreco = "36 imagens custam a partir de 99 reais (contamos como problema a partir de 10)";
    const r = validarEscrito(escrito(comPreco), material(comPreco));
    expect(r.ok ? "" : r.motivos.join(" | ")).toMatch(/preço/);
  });
});
