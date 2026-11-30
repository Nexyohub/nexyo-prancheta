import type { Ambiente, DadosAoVivo, FonteDeLinha, LinhaDoTempo, OrigemDaLinha } from "./aoVivo";
import type { PapelDeRuntime } from "./catalogo";
import type { Mascote } from "./mascotes";


/**
 * Os 15 agentes do workflow da Nexyo (estrutura da plataforma da consultoria, aprovada pelo dono em 21/11), montados só com o que o Hub mede.
 * Cada área tem quem faz e quem revisa, sempre com modelo diferente do autor; o Atlas coordena e aprova.
 * Quem tem fonte lê um papel da fila do Claude, uma origem da linha do tempo (busca, pacote), um ambiente ou a cota.
 * Quem não tem fonte no Hub (revisores, sistemas, gestão) entra "não medido" ou "sem definição", nunca com número inventado.
 */
export type EstadoDoMembro = "rodando" | "na_fila" | "parado" | "falhou" | "de_guarda" | "nao_medido" | "sem_definicao";

export type AreaDaEquipe = "coordenacao" | "prospeccao" | "conteudo" | "material" | "gestao" | "sistemas" | "transversais";
export const AREAS: readonly { id: AreaDaEquipe; nome: string; descricao: string }[] = [
  { id: "coordenacao", nome: "Coordenação", descricao: "Recebe o pedido, divide e dá a aprovação final." },
  { id: "prospeccao", nome: "Prospecção", descricao: "Busca, qualifica e prepara a abordagem; o envio é humano, depois da revisão." },
  { id: "conteudo", nome: "Conteúdo", descricao: "Abordagens, propostas e textos." },
  { id: "material", nome: "Material", descricao: "Pacotes e peças de cada lead." },
  { id: "gestao", nome: "Gestão", descricao: "Tarefas, agenda, follow-up, caixa e cobrança." },
  { id: "sistemas", nome: "Sistemas", descricao: "Quem constrói e mantém o Hub." },
  { id: "transversais", nome: "Transversais", descricao: "Segurança, versionamento e publicação, a serviço de todas as áreas." },
];

/** Coordena (Atlas), faz (implementa, sempre com revisor) ou revisa (aponta e devolve ao autor). */
export type FluxoDoAgente = "coordena" | "faz" | "revisa";

export type SubagenteDoMembro = {
  nome: string;
  funcao: string;
  /** Só quando o subagente lê uma fonte do Hub; `null` = não medido aqui. */
  estado: EstadoDoMembro | null;
  producao: string | null;
};

export type MembroDaEquipe = {
  id: Mascote;
  nome: string;
  funcao: string;
  descricao: string;
  area: AreaDaEquipe;
  fluxo: FluxoDoAgente;
  /** Quem revisa o que este agente faz; `null` para quem coordena ou revisa. */
  revisadoPor: Mascote | null;
  /** Quem este agente revisa (vazio para quem não revisa). */
  revisa: Mascote[];
  /** A regra que este agente nunca quebra. */
  nunca: string;
  subagentes: SubagenteDoMembro[];
  /** Papel de runtime que o daemon do Claude atende por este agente; `null` = não é um papel da fila. */
  papel: string | null;
  modelo: string;
  ferramentas: string[];
  estado: EstadoDoMembro;
  /** O que está fazendo agora, em uma linha; `null` = nada em curso. */
  agora: string | null;
  desde: string | null;
  naFila: number;
  /** Frase do ambiente ou da fonte que explica o estado (sem sinal, cota cheia, fonte que falhou). */
  nota: string | null;
  /** Por que está em falha; só com `estado === "falhou"`. */
  travou: string | null;
  /** "12 empresas hoje"; `null` = não há o que contar. */
  producao: string | null;
  /** Medida real de 0 a 1 para a barra (só a cota tem). */
  medida: { valor: number; teto: number } | null;
  historico: LinhaDoTempo[];
};

type Fonte =
  | { tipo: "papel"; papel: string; ambiente?: Ambiente["chave"] }
  | { tipo: "origem"; origem: OrigemDaLinha; papel?: string; ambiente?: Ambiente["chave"] }
  | { tipo: "cota" }
  /** Sem fonte no Hub: o estado é fixo e a nota diz por quê. */
  | { tipo: "fora"; estado: "nao_medido" | "sem_definicao"; nota: string };

type Subagente = { nome: string; funcao: string; fonte?: Fonte };

type Definicao = {
  id: Mascote; nome: string; funcao: string; descricao: string; area: AreaDaEquipe; fluxo: FluxoDoAgente; revisadoPor?: Mascote;
  /** Modelo do workflow (família); o declarado em `agentes/permissoes.json` vence quando o papel existe lá. */
  modelo: string; nunca: string; subagentes: Subagente[]; fonte: Fonte;
};

export const COORDENADOR: Mascote = "atlas";

const REVISA_FORA: Fonte = { tipo: "fora", estado: "nao_medido", nota: "Revisa na sessão de trabalho, fora do Hub; aqui não há o que medir." };
const PREVISTO: Fonte = { tipo: "fora", estado: "sem_definicao", nota: "Previsto no workflow; ainda não roda no Hub." };

export const DEFINICOES: readonly Definicao[] = [
  { id: "atlas", nome: "Atlas", funcao: "Coordenador", area: "coordenacao", fluxo: "coordena", modelo: "Sonnet",
    fonte: { tipo: "papel", papel: "geral", ambiente: "claude" },
    descricao: "Tira o pedido da fila do Claude, chama o agente certo e dá a aprovação final.",
    nunca: "Nunca implementa: orquestra, confere e aprova.",
    subagentes: [{ nome: "Triagem", funcao: "Classifica o pedido e escolhe a área." }, { nome: "Conferência", funcao: "Confere o critério de pronto antes de aprovar." }] },
  { id: "radar", nome: "Radar", funcao: "Prospecção", area: "prospeccao", fluxo: "faz", revisadoPor: "balanca", modelo: "Sonnet",
    fonte: { tipo: "papel", papel: "prospector" },
    descricao: "Busca empresas, qualifica com fato observado e prepara quem vale a abordagem.",
    nunca: "Nunca envia mensagem: quem envia é uma pessoa, depois da revisão.",
    subagentes: [
      { nome: "Busca", funcao: "Roda a fila de buscas de empresas em segundo plano.", fonte: { tipo: "origem", origem: "busca", ambiente: "worker" } },
      { nome: "Qualificação", funcao: "Mede o que a empresa mostra on-line e diz o que falta.", fonte: { tipo: "papel", papel: "qualificador" } },
    ] },
  { id: "balanca", nome: "Balança", funcao: "Revisor comercial", area: "prospeccao", fluxo: "revisa", modelo: "Opus", fonte: REVISA_FORA,
    descricao: "Revisa abordagem e proposta antes do envio humano: fato, valor, promessa e prazo.",
    nunca: "Nunca deixa passar promessa que a entrega não sustenta nem fato sem fonte.",
    subagentes: [{ nome: "Promessa", funcao: "Corta o que a entrega não sustenta." }, { nome: "Fatos", funcao: "Confere cada fato do lead contra a fonte." }] },
  { id: "pena", nome: "Pena", funcao: "Redator", area: "conteudo", fluxo: "faz", revisadoPor: "lupa", modelo: "Opus",
    fonte: { tipo: "papel", papel: "redator" },
    descricao: "Escreve abordagens e propostas a partir dos fatos do lead.",
    nunca: "Nunca inventa dado, case ou número, e nunca envia.",
    subagentes: [{ nome: "Abordagem", funcao: "Primeira mensagem, com o fato observado." }, { nome: "Proposta", funcao: "Rascunho da proposta a partir das necessidades medidas." }] },
  { id: "lupa", nome: "Lupa", funcao: "Revisor de texto", area: "conteudo", fluxo: "revisa", modelo: "Codex", fonte: REVISA_FORA,
    descricao: "Revisa tom, fatos e ortografia do que a Pena escreveu.",
    nunca: "Nunca reescreve a peça inteira: aponta e devolve ao autor.",
    subagentes: [{ nome: "Fatos", funcao: "Confere números e afirmações." }, { nome: "Tom", funcao: "Tira exagero e frase vazia." }] },
  { id: "lumi", nome: "Lumi", funcao: "Material", area: "material", fluxo: "faz", revisadoPor: "prisma", modelo: "Opus",
    fonte: { tipo: "origem", origem: "pacote", papel: "producao-sites" },
    descricao: "Monta o pacote e as peças de cada lead a partir da necessidade medida.",
    nunca: "Nunca entrega peça com promessa de resultado ou marca de terceiro.",
    subagentes: [{ nome: "Pacotes", funcao: "Monta o pacote de cada lead." }, { nome: "Peças", funcao: "Prepara catálogo, página e imagem." }] },
  { id: "prisma", nome: "Prisma", funcao: "Revisor de material", area: "material", fluxo: "revisa", modelo: "Codex", fonte: REVISA_FORA,
    descricao: "Revisa pacote e peça: contraste, leitura e o que foi prometido.",
    nunca: "Nunca revisa o que ele mesmo montou.",
    subagentes: [{ nome: "Leitura", funcao: "Confere contraste, texto e tamanho." }, { nome: "Escopo", funcao: "Confere se a peça cabe no pacote." }] },
  { id: "ritmo", nome: "Ritmo", funcao: "Gestão do dia", area: "gestao", fluxo: "faz", revisadoPor: "abaco", modelo: "Sonnet", fonte: PREVISTO,
    descricao: "Organiza tarefas, agenda, follow-up e a tela Hoje.",
    nunca: "Nunca remarca compromisso com cliente sem avisar a equipe.",
    subagentes: [{ nome: "Tarefas", funcao: "Atualiza o que falta fazer." }, { nome: "Agenda", funcao: "Marca e confirma compromissos." }, { nome: "Follow-up", funcao: "Lembra quem precisa de retorno." }] },
  { id: "cofre", nome: "Cofre", funcao: "Caixa e cobrança", area: "gestao", fluxo: "faz", revisadoPor: "abaco", modelo: "Opus", fonte: PREVISTO,
    descricao: "Concilia entradas e saídas e lista o que venceu.",
    nunca: "Nunca move dinheiro nem cobra ninguém: só prepara e mostra.",
    subagentes: [{ nome: "Cobrança", funcao: "Lista o que venceu e quem avisar." }, { nome: "Caixa", funcao: "Cruza o extrato com os lançamentos." }] },
  { id: "abaco", nome: "Ábaco", funcao: "Revisor de gestão", area: "gestao", fluxo: "revisa", modelo: "Codex", fonte: REVISA_FORA,
    descricao: "Revisa lançamentos, valores e prazos de Ritmo e Cofre.",
    nunca: "Nunca aprova total que ele não refez.",
    subagentes: [{ nome: "Valores", funcao: "Refaz as contas e confere os totais." }, { nome: "Prazos", funcao: "Confere datas de vencimento e entrega." }] },
  { id: "forja", nome: "Forja", funcao: "Sistemas", area: "sistemas", fluxo: "faz", revisadoPor: "bussola", modelo: "Opus",
    fonte: { tipo: "fora", estado: "nao_medido", nota: "Constrói o Hub no repositório, fora desta tela." },
    descricao: "Constrói o Hub: banco, acesso, rotas, WhatsApp, telas, prospecção e agentes.",
    nunca: "Nunca apaga dado de produção nem publica sem os gates e a revisão.",
    subagentes: [
      { nome: "Banco", funcao: "Schema, migração e consulta." }, { nome: "Acesso", funcao: "Login, sessão e isolamento entre orgs." },
      { nome: "APIs", funcao: "Rotas e contratos da API." }, { nome: "WhatsApp", funcao: "Instâncias, ponte, fila e teto diário." },
      { nome: "Telas", funcao: "Componentes e design system." }, { nome: "Prospecção", funcao: "Descoberta, qualificação e export." },
      { nome: "Agentes", funcao: "Daemon do Claude, MCP e chat por lead." },
    ] },
  { id: "bussola", nome: "Bússola", funcao: "Revisor de código", area: "sistemas", fluxo: "revisa", modelo: "Codex", fonte: REVISA_FORA,
    descricao: "Revisa o que a Forja fez: bug, dado exposto e migração.",
    nunca: "Nunca aprova migração sem conferir a cópia de segurança.",
    subagentes: [{ nome: "Código", funcao: "Procura bug e erro de lógica." }, { nome: "Dados", funcao: "Confere migração e cópia de segurança." }] },
  { id: "trilho", nome: "Trilho", funcao: "Versionamento", area: "transversais", fluxo: "faz", revisadoPor: "escudo", modelo: "Haiku",
    fonte: { tipo: "fora", estado: "nao_medido", nota: "Registra no git, fora desta tela." },
    descricao: "Guarda cada versão e mantém o histórico de integração.",
    nunca: "Nunca apaga histórico nem sobrescreve o trabalho de outra sessão.",
    subagentes: [{ nome: "Versões", funcao: "Um commit por tarefa, com descrição curta." }, { nome: "Integração", funcao: "Rebase, gates e merge na main." }] },
  { id: "farol", nome: "Farol", funcao: "Publicação e WhatsApp", area: "transversais", fluxo: "faz", revisadoPor: "escudo", modelo: "Sonnet",
    fonte: { tipo: "papel", papel: "atendente", ambiente: "whatsapp" },
    descricao: "Publica e envia só o que foi aprovado: o deploy do Hub e a ponte do WhatsApp.",
    nunca: "Nunca publica nem envia sem aprovação.",
    subagentes: [{ nome: "Deploy", funcao: "Sobe a versão aprovada e confere no ar." }, { nome: "Ponte WhatsApp", funcao: "Liga o Hub ao WhatsApp e envia o aprovado." }] },
  { id: "escudo", nome: "Escudo", funcao: "Segurança e cota", area: "transversais", fluxo: "revisa", modelo: "Opus", fonte: { tipo: "cota" },
    descricao: "Confere acesso, segredo e dado pessoal, e segura os envios no teto diário de cada número.",
    nunca: "Nunca guarda nem repete senha ou chave, e nunca libera envio acima do teto.",
    subagentes: [{ nome: "Acessos e segredos", funcao: "Quem vê o quê e onde há chave solta." }, { nome: "Cota", funcao: "O teto diário de envios por número." }] },
];

const LIMITE_DO_HISTORICO = 4;
/** Falha mais velha que isto é história, não estado: o agente volta a "parado" e a falha fica no histórico. */
const HORAS_DE_FALHA = 24;

const FONTE: Record<OrigemDaLinha, FonteDeLinha> = { pedido: "pedidos", busca: "buscas", pacote: "pacotes" };
const ROTULO_DA_FONTE: Record<FonteDeLinha, string> = { pedidos: "a fila do Claude", buscas: "as buscas de empresas", pacotes: "os pacotes" };
const fonteDe = (f: Fonte): FonteDeLinha | null => (f.tipo === "cota" || f.tipo === "fora" ? null : f.tipo === "origem" ? FONTE[f.origem] : "pedidos");

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const talvezMais = (parcial: boolean, frase: string) => (parcial ? `pelo menos ${frase}` : frase);

function linhasDe(f: Fonte, linhas: LinhaDoTempo[]): LinhaDoTempo[] {
  if (f.tipo === "cota" || f.tipo === "fora") return [];
  if (f.tipo === "origem") return linhas.filter((l) => l.origem === f.origem || (!!f.papel && l.papel === f.papel));
  return linhas.filter((l) => l.papel === f.papel);
}

function producao(f: Fonte, dados: DadosAoVivo): string | null {
  const h = dados.hoje;
  const fonte = fonteDe(f);
  if (fonte && dados.naoLidas.includes(fonte)) return null;
  if (f.tipo === "fora") return null;
  if (f.tipo === "cota") return dados.cota ? `${dados.cota.enviados} de ${dados.cota.teto} envios hoje` : null;
  if (!h) return null;
  if (f.tipo === "origem" && f.origem === "busca") return talvezMais(h.parcial.buscas, `${plural(h.empresas, "empresa", "empresas")} hoje`);
  if (f.tipo === "origem" && f.origem === "pacote") return talvezMais(h.parcial.pacotes, `${plural(h.pacotes, "pacote", "pacotes")} hoje`);
  const papel = f.papel;
  return papel ? talvezMais(h.parcial.pedidos, `${plural(h.respondidos[papel] ?? 0, "pedido respondido", "pedidos respondidos")} hoje`) : null;
}

/** A última linha que terminou: se ela falhou e nada começou depois, o agente está em falha. */
function falhaRecente(minhas: LinhaDoTempo[], agora: number): LinhaDoTempo | null {
  if (minhas.some((l) => l.estado === "rodando")) return null;
  const terminadas = minhas
    .filter((l) => l.estado === "concluida" || l.estado === "falhou" || l.estado === "cancelada")
    .sort((a, b) => Date.parse(b.terminadoEm ?? b.criadoEm) - Date.parse(a.terminadoEm ?? a.criadoEm));
  const ultima = terminadas[0];
  if (ultima?.estado !== "falhou") return null;
  return agora - Date.parse(ultima.terminadoEm ?? ultima.criadoEm) <= HORAS_DE_FALHA * 3600_000 ? ultima : null;
}

type Medicao = Pick<MembroDaEquipe, "papel" | "modelo" | "ferramentas" | "estado" | "agora" | "desde" | "naFila" | "nota" | "travou" | "producao" | "medida" | "historico">;

/** "sonnet" (permissoes.json) vira "Sonnet", como o workflow escreve. */
const familia = (m: string) => m.charAt(0).toUpperCase() + m.slice(1);

/** O estado de uma fonte, do mais grave ao mais calmo. Vale para o agente e para cada subagente que lê uma fonte. */
function medir(f: Fonte, modeloDoWorkflow: string, dados: DadosAoVivo, papeis: PapelDeRuntime[]): Medicao {
  const papel = f.tipo === "papel" || f.tipo === "origem" ? f.papel ?? null : null;
  const declarado = papel ? papeis.find((p) => p.id === papel) : undefined;
  const agente = papel ? dados.agentes.find((a) => a.papel === papel) : undefined;
  const ambiente = (f.tipo === "papel" || f.tipo === "origem") && f.ambiente ? dados.ambientes.find((a) => a.chave === f.ambiente) : undefined;
  const minhas = linhasDe(f, dados.linhas);
  const rodando = minhas.find((l) => l.estado === "rodando");
  const naFila = minhas.filter((l) => l.estado === "na_fila").length;
  const base = {
    papel, modelo: declarado?.modelo ? familia(declarado.modelo) : modeloDoWorkflow, ferramentas: declarado?.ferramentas ?? [],
    naFila, producao: producao(f, dados), historico: minhas.slice(0, LIMITE_DO_HISTORICO),
    medida: null, travou: null, nota: null, desde: null, agora: null,
  } satisfies Partial<Medicao>;

  if (f.tipo === "fora") return { ...base, estado: f.estado, nota: f.nota };

  if (f.tipo === "cota") {
    const c = dados.cota;
    if (!c) return { ...base, estado: "nao_medido", nota: dados.avisos.includes("a cota de envios") ? "Não deu para ler a cota agora." : "Nenhuma ponte de WhatsApp nesta organização." };
    const cheia = c.enviados >= c.teto;
    return { ...base, estado: "de_guarda", medida: { valor: c.enviados, teto: c.teto }, agora: "Envios de hoje", nota: cheia ? "Teto de hoje atingido: os próximos envios esperam amanhã." : null };
  }

  const fonte = fonteDe(f);
  if (fonte && dados.naoLidas.includes(fonte)) return { ...base, estado: "nao_medido", nota: `Não deu para ler ${ROTULO_DA_FONTE[fonte]} agora.` };

  if (ambiente?.estado === "fora") return { ...base, estado: "falhou", travou: ambiente.nota, nota: ambiente.nota, agora: rodando?.detalhe ?? rodando?.titulo ?? null };

  if (rodando || agente?.estado === "rodando") {
    return { ...base, estado: "rodando", agora: agente?.fazendo ?? rodando?.detalhe ?? rodando?.titulo ?? null, desde: agente?.desde ?? rodando?.iniciadoEm ?? rodando?.criadoEm ?? null, nota: ambiente?.estado === "ok" ? null : ambiente?.nota ?? null };
  }

  const falha = falhaRecente(minhas, Date.parse(dados.geradoEm));
  if (falha) return { ...base, estado: "falhou", travou: falha.detalhe ?? `${falha.titulo}: falhou sem mensagem.`, agora: falha.titulo };

  if (naFila > 0 || agente?.estado === "na_fila") return { ...base, estado: "na_fila", agora: agente?.fazendo ?? null, desde: agente?.desde ?? null, nota: ambiente?.estado === "ok" ? null : ambiente?.nota ?? null };

  if (ambiente && ambiente.estado !== "ok") return { ...base, estado: "nao_medido", nota: ambiente.nota };
  if (agente?.estado === "sem_definicao" && f.tipo === "papel") return { ...base, estado: "sem_definicao", nota: "Previsto no plano; ainda não roda." };
  return { ...base, estado: "parado" };
}

/**
 * O nó do agente carrega o pior estado dos subagentes que leem fonte: busca do Radar em falha deixa o Radar em falha, com o motivo.
 * O trabalho do próprio agente vence: Radar rodando segue rodando, e a falha da Busca fica no chip do subagente. Fila de subagente é fila do agente.
 * O histórico junta as linhas do agente e dos subagentes, mais recente primeiro.
 */
function somar(proprio: Medicao, subs: { nome: string; m: Medicao }[]): Medicao {
  const historico = [proprio, ...subs.map((x) => x.m)].flatMap((m) => m.historico)
    .sort((a, b) => Date.parse(b.terminadoEm ?? b.iniciadoEm ?? b.criadoEm) - Date.parse(a.terminadoEm ?? a.iniciadoEm ?? a.criadoEm))
    .slice(0, LIMITE_DO_HISTORICO);
  const naFila = proprio.naFila + subs.reduce((t, x) => t + x.m.naFila, 0);
  if (proprio.estado === "falhou" || proprio.estado === "rodando") return { ...proprio, historico, naFila };
  const falha = subs.find((x) => x.m.estado === "falhou");
  if (falha) return { ...proprio, historico, naFila, estado: "falhou", agora: falha.m.agora, travou: `${falha.nome}: ${falha.m.travou}`, nota: falha.m.nota };
  const roda = subs.find((x) => x.m.estado === "rodando");
  if (roda) return { ...proprio, historico, naFila, estado: "rodando", agora: `${roda.nome}: ${roda.m.agora ?? "rodando"}`, desde: roda.m.desde };
  if (naFila > 0 && proprio.estado !== "na_fila") return { ...proprio, historico, naFila, estado: "na_fila", nota: null };
  return { ...proprio, historico, naFila };
}

export function montarEquipe(dados: DadosAoVivo, papeis: PapelDeRuntime[]): MembroDaEquipe[] {
  return DEFINICOES.map((d): MembroDaEquipe => {
    const medidos = d.subagentes.flatMap((sub) => (sub.fonte ? [{ nome: sub.nome, m: medir(sub.fonte, d.modelo, dados, papeis) }] : []));
    const medidoDe = (nome: string) => medidos.find((x) => x.nome === nome)?.m;
    return {
      id: d.id, nome: d.nome, funcao: d.funcao, descricao: d.descricao, area: d.area, fluxo: d.fluxo, nunca: d.nunca,
      revisadoPor: d.revisadoPor ?? null,
      revisa: DEFINICOES.filter((x) => x.revisadoPor === d.id).map((x) => x.id),
      subagentes: d.subagentes.map((sub) => ({ nome: sub.nome, funcao: sub.funcao, estado: medidoDe(sub.nome)?.estado ?? null, producao: medidoDe(sub.nome)?.producao ?? null })),
      ...somar(medir(d.fonte, d.modelo, dados, papeis), medidos),
    };
  });
}

export const ROTULO_DO_MEMBRO: Record<EstadoDoMembro, string> = {
  rodando: "Rodando", na_fila: "Na fila", parado: "Parado", falhou: "Com falha", de_guarda: "De guarda", nao_medido: "Não medido", sem_definicao: "Sem definição",
};

/** "8 agentes · 3 rodando · 4 parados · 1 com falha": só entra o que tem. */
export function resumoDaEquipe(m: MembroDaEquipe[]): string {
  const n = (e: EstadoDoMembro) => m.filter((x) => x.estado === e).length;
  const partes = [
    plural(m.length, "agente", "agentes"),
    `${n("rodando")} rodando`,
    n("na_fila") ? `${n("na_fila")} na fila` : "",
    n("parado") ? plural(n("parado"), "parado", "parados") : "",
    n("falhou") ? `${n("falhou")} com falha` : "",
    n("nao_medido") ? plural(n("nao_medido"), "não medido", "não medidos") : "",
    n("sem_definicao") ? `${n("sem_definicao")} sem definição` : "",
  ];
  return partes.filter(Boolean).join(" · ");
}

/** Quem responde por um papel do daemon: o agente que o lê, ou o agente-pai do subagente que o lê (o qualificador é do Radar). */
export function membroDoPapel(equipe: MembroDaEquipe[], papel: string | null): MembroDaEquipe | undefined {
  if (!papel) return undefined;
  const direto = equipe.find((m) => m.papel === papel);
  if (direto) return direto;
  const dono = DEFINICOES.find((d) => d.subagentes.some((s) => s.fonte && s.fonte.tipo !== "cota" && s.fonte.tipo !== "fora" && s.fonte.papel === papel));
  return dono ? equipe.find((m) => m.id === dono.id) : undefined;
}

/** O par de quem faz: o revisor, com o modelo de cada um. O workflow exige modelo diferente. */
export const revisorDe = (equipe: MembroDaEquipe[], m: MembroDaEquipe) => (m.revisadoPor ? equipe.find((x) => x.id === m.revisadoPor) : undefined);
