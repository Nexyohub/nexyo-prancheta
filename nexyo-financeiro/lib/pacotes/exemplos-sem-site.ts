import { montarPecasSemSite, type PecasSemSite } from "./pecas-sem-site";
import { faixaDeSeguidores } from "./presenca";
import type { ConteudoDaDirecaoSemSite } from "./validar-direcao-sem-site.rota";

/**
 * Leads FICTÍCIOS (nome, @, bio, seguidores: nada existe) com uma direção válida e plausível cada um (a `apresentacao` é uma frase citável inteira da bio limpa;
 * cada bio passa a régua de riqueza B: apresentação + 3 outras frases, 200 caracteres citáveis), de 3 segmentos
 * diferentes. Servem aos testes e à captura dos prints (`scripts/revisao/capturar-sem-site.mjs`). Sem telefone nem e-mail.
 */
export type ExemploSemSite = {
  chave: string;
  lead: { nome: string; segmento: string; instagram: string; site_url: null; bio: string };
  seguidores: number;
  direcao: ConteudoDaDirecaoSemSite;
};

export const EXEMPLOS_SEM_SITE: ExemploSemSite[] = [
  {
    chave: "tatuagem",
    lead: {
      nome: "Traço Vivo Tattoo", segmento: "servicos", instagram: "tracovivo.tattoo", site_url: null,
      bio: "Estúdio de tatuagem autoral em Florianópolis. Traço fino, fineline e blackwork. Atendimento com hora marcada, ambiente reservado e material descartável. Cada projeto é desenhado junto com o cliente, do esboço à pele. Agenda no tracovivo.link",
    },
    seguidores: 8_400,
    direcao: {
      visual: { paleta: { fundo: "#15110e", texto: "#f1ebe3", acento: "#e2a35a", apoio: "#241d18" }, tipografia: { titulo: "Syne", corpo: "Work Sans" }, layout: "editorial", tom: "autoral" },
      ordemPresenca: ["link_na_bio", "seguidores", "whatsapp", "email", "site"], blocosLinks: ["contato", "instagram", "servicos"], estiloBotao: "contorno",
      textos: {
        titulo: "O traço do estúdio, como o perfil mostra hoje", subtitulo: "Um olhar sobre a bio e as informações públicas do perfil, item por item.",
        tituloBloco: "Nas palavras do estúdio", marcaPost: "de um post",
        itens: { site: "Site do estúdio", link_na_bio: "Link na bio", whatsapp: "WhatsApp à vista", email: "E-mail à vista", seguidores: "Tamanho do perfil" },
        botoes: { instagram: "Ver o perfil no Instagram", contato: "Mandar uma mensagem", servicos: "Ver os desenhos" },
        avatar: "TV",
      },
      apresentacao: "Estúdio de tatuagem autoral em Florianópolis.",
      citacoes: ["Traço fino, fineline e blackwork.", "Atendimento com hora marcada, ambiente reservado e material descartável.", "Cada projeto é desenhado junto com o cliente, do esboço à pele."],
    },
  },
  {
    chave: "confeitaria",
    lead: {
      nome: "Doce Ateliê da Bia", segmento: "alimentacao", instagram: "doceatelie.bia", site_url: null,
      bio: "Confeitaria artesanal em Joinville. Bolos decorados, doces finos e caixas de presente. Encomendas com antecedência, tudo feito à mão. Sabores da estação, com frutas frescas e flores comestíveis da serra.",
    },
    seguidores: 23_000,
    direcao: {
      visual: { paleta: { fundo: "#fbf3ea", texto: "#3b2a22", acento: "#a8472f", apoio: "#f2e0cd" }, tipografia: { titulo: "Fraunces", corpo: "Nunito Sans" }, layout: "cartoes", tom: "caseiro" },
      ordemPresenca: ["whatsapp", "email", "link_na_bio", "seguidores", "site"], blocosLinks: ["servicos", "contato", "instagram"], estiloBotao: "pilula",
      textos: {
        titulo: "Como a confeitaria aparece no Instagram", subtitulo: "Olhamos só a bio e o que o perfil mostra em público, sem entrar no negócio.",
        tituloBloco: "O que a confeitaria conta", marcaPost: "tirado de um post",
        itens: { site: "Site próprio", link_na_bio: "Link na bio", whatsapp: "WhatsApp na bio", email: "E-mail na bio", seguidores: "Seguidores do perfil" },
        botoes: { instagram: "Abrir o perfil", contato: "Enviar uma mensagem", servicos: "Ver os doces" },
        avatar: "Bia",
      },
      apresentacao: "Bolos decorados, doces finos e caixas de presente.",
      citacoes: ["Encomendas com antecedência, tudo feito à mão.", "Confeitaria artesanal em Joinville.", "Sabores da estação, com frutas frescas e flores comestíveis da serra."],
    },
  },
  {
    chave: "fisioterapia",
    lead: {
      nome: "Corpo em Movimento Fisio", segmento: "clinicas", instagram: "corpoemmovimento.fisio", site_url: null,
      bio: "Clínica de fisioterapia em Curitiba. Fisioterapia ortopédica, pilates clínico e reabilitação esportiva. Atendimento individual. Plano de tratamento feito sob medida para cada paciente, com acompanhamento próximo.",
    },
    seguidores: 640,
    direcao: {
      visual: { paleta: { fundo: "#f3f8f8", texto: "#0f2c2e", acento: "#0d6468", apoio: "#dcebeb" }, tipografia: { titulo: "Plus Jakarta Sans", corpo: "Source Sans 3" }, layout: "hero-imagem", tom: "sereno" },
      ordemPresenca: ["site", "link_na_bio", "whatsapp", "email", "seguidores"], blocosLinks: ["instagram", "servicos", "contato"], estiloBotao: "cheio",
      textos: {
        titulo: "A presença da clínica no Instagram", subtitulo: "Um diagnóstico só com a bio e as informações públicas do perfil da clínica.",
        tituloBloco: "O que a clínica diz de si", marcaPost: "de um post",
        itens: { site: "Site da clínica", link_na_bio: "Link na bio", whatsapp: "WhatsApp público", email: "E-mail público", seguidores: "Alcance do perfil" },
        botoes: { instagram: "Seguir no Instagram", contato: "Entrar em contato", servicos: "Conhecer o atendimento" },
        avatar: "CM",
      },
      apresentacao: "Fisioterapia ortopédica, pilates clínico e reabilitação esportiva.",
      citacoes: ["Clínica de fisioterapia em Curitiba.", "Atendimento individual.", "Plano de tratamento feito sob medida para cada paciente, com acompanhamento próximo."],
    },
  },
];

/** O rótulo da faixa de seguidores do exemplo, como as peças a mostram. */
export const faixaDoExemplo = (e: ExemploSemSite): string | null => faixaDeSeguidores(e.seguidores)?.rotulo ?? null;

/** As peças do exemplo (sem direção, ou com a direção própria; a direção é obrigatória nas páginas, o `false` serve só ao conteúdo que o Hub gera). */
export function pecasDoExemplo(e: ExemploSemSite, comDirecao = true): PecasSemSite {
  const p = montarPecasSemSite(e.lead, { seguidores: e.seguidores, telefone: null, email: null });
  if (!p) throw new Error(`exemplo ${e.chave}: sem peças`);
  return comDirecao ? { ...p, direcao: { origem: "prancheta", ...e.direcao } } : p;
}
