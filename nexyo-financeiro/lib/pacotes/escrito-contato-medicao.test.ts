import { describe, expect, it } from "vitest";
import { validarEscrito } from "./escrito";
import { ESCRITO_OK } from "./escrito.exemplos-de-teste";
import { montarMaterial } from "./material";

/**
 * 25/11, pacote 7f42762d: a evidência do medidor ("um endereço que começa com http:// e não com https://") reprovava
 * como contato nas travas da Prancheta: "http://" casa ENDERECO. Esquema sem domínio não é endereço; sai SÓ essa frase
 * exata do medidor, e qualquer URL de verdade continua reprovando.
 */
const FONTE = "https://www.marmoraria-exemplo.com.br";
const HTTPS = "depois dos redirecionamentos, o site respondeu num endereço que começa com http:// e não com https://, e o navegador marca a página como não segura";
const material = (evidencia: string) => montarMaterial({
  lead: { nome: "Marmoraria Exemplo", segmento: "construtoras", cidade: "Joinville", uf: "SC", bio: "Bancadas e pias sob medida em granito há 12 anos.", site_url: "marmoraria-exemplo.com.br", site_tipo: "proprio" },
  siteDoLead: { fonte: FONTE, secoes: [{ titulo: "Nossos serviços", paragrafos: ["Atendemos obras residenciais e comerciais."], itens: ["Bancadas de cozinha", "Pias de banheiro", "Escadas em mármore"] }, { titulo: "Clientes", paragrafos: ["“Serviço impecável, entregaram no prazo.” — Ana Souza"], itens: [] }] },
  necessidades: [{ tipo: "site_falha", titulo: "O site não abre em endereço seguro", evidencia, fonte: FONTE, gravidade: 3 }, { tipo: "site_falha", titulo: "Site lento no celular", evidencia: "a página levou 8 segundos para abrir", fonte: FONTE, gravidade: 2 }],
  concorrentes: [{ nome: "Pedras do Vale", url: "https://pedrasdovale.com.br" }],
});
const escrito = (evidencia: string) => {
  const c = structuredClone(ESCRITO_OK);
  c.proposta.diagnostico.push({ titulo: "O site não abre em endereço seguro", evidencia, fonte: FONTE });
  return c;
};
const motivos = (evidencia: string) => { const r = validarEscrito(escrito(evidencia), material(evidencia)); return r.ok ? "" : r.motivos.join(" | "); };

describe("frase do medidor sobre http:// não é contato", () => {
  it("a evidência do medidor passa", () => {
    expect(motivos(HTTPS)).not.toMatch(/contato/);
  });
  it("URL com domínio, @ ou e-mail na mesma evidência continuam reprovando", () => {
    for (const extra of [" Veja em http://marmoraria-exemplo.com.br/contato", " Fale com @marmoraria", " ou www.outro-site.com.br"]) {
      expect(motivos(HTTPS + extra), extra).toMatch(/contato/);
    }
    for (const colado of ["começa com http:// e não com https://192.168.0.1/x", "começa com http:// e não com https://exemplo"]) {
      expect(motivos(colado), colado).toMatch(/contato/);
    }
  });
});
