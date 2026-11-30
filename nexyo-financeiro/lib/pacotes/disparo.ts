import { after } from "next/server";
import { GERADORES_PADRAO, gerarPacote, type DepsDoPacote } from "./orquestrador";
import { lerElegibilidade, type BancoDeElegibilidade } from "@/lib/fluxo/elegibilidade.servidor";
import { criarRepoRelatorios } from "@/lib/propostas/relatorio-publico";
import { clienteDoHub } from "@/lib/propostas/banco";
import { lerContatosDoLead, type BancoDosPacotes } from "./repositorio";
import { baseDoHub } from "@/lib/hub/base";
import { medirSite, medirSiteComLeitura } from "@/lib/fluxo/busca-site.servidor";
import { extrairConteudoDoSite } from "./conteudo-do-site";
import { buscarConcorrentes } from "./concorrentes.servidor";
import { anexarPecasNaProposta } from "./pecas-internas";

/** As dependências de produção: o cliente de service role do dash, o relógio do servidor, os geradores e as leituras do material. */
export function depsDoPacote(banco: BancoDosPacotes): DepsDoPacote {
  // `||` e não `??`: variável vazia também cai na origem de produção (o mesmo fallback de lib/crm/membros.ts). Link
  // relativo num rascunho de WhatsApp é link morto.
  const urlBase = baseDoHub();
  return { banco, agora: () => new Date(), geradores: GERADORES_PADRAO, urlBase, elegibilidade: (o, l) => lerElegibilidade(banco as BancoDosPacotes & BancoDeElegibilidade, o, l),
    analiseDoRelatorio: async (o, id) => (await criarRepoRelatorios(clienteDoHub()).porId(o, id))?.doc.analise ?? null,
    // lead sem necessidades gravadas (qualquer nicho fora dos de software): o pacote mede o site e usa os itens medidos
    medir: medirSite,
    anexarPecas: anexarPecasNaProposta(clienteDoHub),
    contatosDoLead: (o, l) => lerContatosDoLead(banco, o, l),
    // o material do escritor IA: o texto lido da página inicial do site próprio e os concorrentes do nicho na cidade
    lerSiteDoLead: async (url) => {
      const { leitura } = await medirSiteComLeitura(url);
      if (!leitura) return null;
      const conteudo = extrairConteudoDoSite(leitura.html, leitura.url);
      return conteudo.estacionado ? null : { fonte: conteudo.fonte, secoes: conteudo.secoes };
    },
    concorrentes: (lead) => buscarConcorrentes({ nome: lead.nome, segmento: lead.segmento, cidade: lead.cidade, uf: lead.uf, site: lead.site_url }),
  };
}

/**
 * MORTO desde 27/11 (P0, lib/pacotes/desligado.ts): ninguém chama. Não religar sem o caminho da Prancheta e OK do dono.
 * Agenda a geração do pacote para DEPOIS da resposta (`after`): quem qualificou não espera as quatro peças.
 * `gerarPacote` decide sozinho se é caso de pacote. Falha aqui não pode derrubar a triagem, que já foi gravada: vai para
 * o log do servidor com o lead, e a pessoa refaz pelo quadro.
 */
export function dispararPacote(banco: BancoDosPacotes, orgId: string, leadId: string): void {
  after(async () => {
    try {
      await gerarPacote(depsDoPacote(banco), orgId, leadId);
    } catch (e) {
      console.error(`[pacotes] a geração do pacote do lead ${leadId} falhou:`, e instanceof Error ? e.message : e);
    }
  });
}
