// A Aurora vê e opera o Hub (pedido do dono, 24/11). Leituras: tudo o que o painel mostra, só da org do pedido, com a fonte
// e a hora em cada resposta (o invólucro em ferramentas.mjs acrescenta). Ações: só PROPÕEM, como as de antes; quem executa é o
// dash depois do clique em Confirmar no chat da Aurora (lib/hub/leme.servidor.ts), e o dash confere as travas de novo.
import { z } from "zod";
import { CANAIS_SO_A_MAO, bloqueioDoLead, normalizarNome, pedidoPedeContato, perguntaCitaLead } from "./travas.mjs";

const uuid = z.string().min(1).max(64);
const FUSO = "America/Sao_Paulo";
const DIA_MS = 86_400_000;
/** Reagendar: no mínimo 5 minutos à frente (o ciclo do piloto precisa ver) e no máximo 30 dias. */
const REAGENDAR_MIN_MS = 5 * 60_000;
const REAGENDAR_MAX_MS = 30 * DIA_MS;

const diaLocal = (iso) => (iso ? new Date(iso).toLocaleDateString("sv-SE", { timeZone: FUSO }) : null);
const contarPor = (linhas, col) => linhas.reduce((m, l) => ((m[l[col]] = (m[l[col]] ?? 0) + 1), m), {});

/**
 * `h` traz o que ferramentas.mjs já tem: banco, org, agora(), leadDoOrg, pedidoAtual, proporAcao, liberarContato.
 * Cada definição declara `fontes` (as tabelas que lê) e `vazio(r)`: o invólucro devolve `procurado_em` quando nada foi achado.
 */
export function ferramentasDaAurora(h) {
  const { banco, org } = h;
  const nomes = async (ids) => {
    const unicos = [...new Set(ids.filter(Boolean))];
    const m = {};
    for (const id of unicos) m[id] = (await h.leadDoOrg(id))?.nome ?? null;
    return m;
  };

  return [
    {
      nome: "piloto_ler",
      descricao: "Mostra o piloto automático agora: chave e pausa, próximos contatos, revisões, eventos, pacotes e a fila do dono. Só leitura.",
      fontes: ["hub_piloto_config", "hub_piloto_contatos", "hub_piloto_contatos_canal", "hub_piloto_revisoes", "hub_piloto_eventos", "hub_pacotes", "hub_piloto_leads"],
      vazio: (r) => !r.situacao && r.contatos.length === 0,
      entrada: { limite: z.number().int().min(1).max(50).default(20) },
      async executar({ limite }) {
        const [cfg] = await banco.listar("hub_piloto_config", org, { limite: 1 });
        const wa = await banco.listar("hub_piloto_contatos", org, { ordem: ["liberar_em", "desc"], limite });
        const outros = await banco.listar("hub_piloto_contatos_canal", org, { ordem: ["liberar_em", "desc"], limite });
        const revisoes = await banco.listar("hub_piloto_revisoes", org, { ordem: ["criado_em", "desc"], limite });
        const eventos = await banco.listar("hub_piloto_eventos", org, { ordem: ["criado_em", "desc"], limite });
        const pacotes = await banco.listar("hub_pacotes", org, { ordem: ["criado_em", "desc"], limite });
        const fila = (await banco.listar("hub_piloto_leads", org, { limite: 200 })).filter((x) => x.situacao === "fila_do_dono" || x.situacao === "falhou");
        const contatos = [...wa.map((c) => ({ ...c, canal: "whatsapp" })), ...outros];
        const n = await nomes([...contatos, ...revisoes, ...pacotes, ...fila].map((x) => x.lead_id));
        return {
          situacao: cfg
            ? { ligado: cfg.ligado, pausado: cfg.pausado, pausa_motivo: cfg.pausa_motivo ?? null, pausado_em: cfg.pausado_em ?? null, retomado_em: cfg.retomado_em ?? null,
                email_ligado: cfg.email_ligado ?? false, proximo_envio_em: cfg.proximo_envio_em ?? null, ponte_vista_em: cfg.ponte_vista_em ?? null, ciclo_em: cfg.ciclo_em ?? null }
            : null,
          contatos: contatos.map((c) => ({ id: c.id, lead_id: c.lead_id, lead_nome: n[c.lead_id], tipo: c.tipo, canal: c.canal, estado: c.estado, motivo: c.motivo ?? null, liberar_em: c.liberar_em, enviado_em: c.enviado_em ?? null })),
          revisoes: revisoes.map((r) => ({ lead_id: r.lead_id, lead_nome: n[r.lead_id], tipo: r.tipo, aprovado: r.aprovado, revisor: r.revisor, criado_em: r.criado_em })),
          eventos: eventos.map((e) => ({ tipo: e.tipo, lead_id: e.lead_id ?? null, criado_em: e.criado_em })),
          pacotes: pacotes.map((p) => ({ id: p.id, lead_id: p.lead_id, lead_nome: n[p.lead_id], status: p.status, criado_em: p.criado_em, enviado_em: p.enviado_em ?? null })),
          fila_do_dono: fila.map((x) => ({ lead_id: x.lead_id, lead_nome: n[x.lead_id], etapa: x.etapa, situacao: x.situacao, atualizado_em: x.atualizado_em })),
          dados_de_terceiro: { motivos_das_revisoes: revisoes.map((r) => ({ lead_id: r.lead_id, motivos: r.motivos ?? [] })), motivos_da_fila: fila.map((x) => ({ lead_id: x.lead_id, motivo: x.motivo ?? null })) },
        };
      },
    },
    {
      nome: "conversas_recentes_ler",
      descricao: "Lista as conversas mais recentes da organização (todos os leads), com canal, estado e última mensagem. Para ler uma, use conversa_ler.",
      fontes: ["conversas", "crm_leads"],
      vazio: (r) => r.conversas.length === 0,
      entrada: { limite: z.number().int().min(1).max(50).default(15) },
      async executar({ limite }) {
        const cs = await banco.listar("conversas", org, { ordem: ["ultima_msg_em", "desc"], limite });
        const n = await nomes(cs.map((c) => c.contato_id));
        return { conversas: cs.map((c) => ({ id: c.id, lead_id: c.contato_id, lead_nome: n[c.contato_id], canal: c.canal, estado: c.estado, ultima_msg_em: c.ultima_msg_em, primeira_resposta_em: c.primeira_resposta_em ?? null })) };
      },
    },
    {
      nome: "campanhas_ler",
      descricao: "Mostra as campanhas e a fila de envio dos canais (quantos por estado e os itens mais recentes, sem destino nem texto). Só leitura.",
      fontes: ["crm_campanhas", "canais_fila"],
      vazio: (r) => r.campanhas.length === 0 && r.fila.total === 0,
      entrada: { limite: z.number().int().min(1).max(50).default(15) },
      async executar({ limite }) {
        const campanhas = await banco.listar("crm_campanhas", org, { ordem: ["criado_em", "desc"], limite });
        const fila = await banco.listar("canais_fila", org, { ordem: ["criado_em", "desc"], limite: 500 });
        const n = await nomes(fila.slice(0, limite).map((f) => f.lead_id));
        return {
          campanhas: campanhas.map((c) => ({ id: c.id, status: c.status, tipo: c.tipo, total: c.total, enviados: c.enviados, falharam: c.falharam, pulados: c.pulados, inicio_em: c.inicio_em ?? null, fim_em: c.fim_em ?? null })),
          fila: {
            total: fila.length,
            por_estado: contarPor(fila, "estado"),
            recentes: fila.slice(0, limite).map((f) => ({ id: f.id, estado: f.estado, origem: f.origem ?? null, lead_id: f.lead_id ?? null, lead_nome: n[f.lead_id] ?? null, tentativas: f.tentativas ?? 0, erro: f.erro ?? null, criado_em: f.criado_em })),
          },
        };
      },
    },
    {
      nome: "propostas_ler",
      descricao: "Lista propostas e relatórios (de um lead ou os mais recentes): título, versão, estado e data. Valores nunca vêm: preço é do dono.",
      fontes: ["crm_propostas", "crm_relatorios"],
      vazio: (r) => r.propostas.length === 0 && r.relatorios.length === 0,
      entrada: { lead_id: uuid.optional(), limite: z.number().int().min(1).max(30).default(10) },
      async executar({ lead_id, limite }) {
        if (lead_id && !(await h.leadDoOrg(lead_id))) return { propostas: [], relatorios: [], erro: "lead_nao_encontrado" };
        const eq = lead_id ? { lead_id } : {};
        const ps = await banco.listar("crm_propostas", org, { eq, ordem: ["created_at", "desc"], limite });
        const rs = await banco.listar("crm_relatorios", org, { eq, ordem: ["created_at", "desc"], limite });
        const n = await nomes([...ps, ...rs].map((x) => x.lead_id));
        return {
          propostas: ps.map((p) => ({ id: p.id, lead_id: p.lead_id, lead_nome: n[p.lead_id], versao: p.versao, status: p.status, titulo: typeof p.doc?.titulo === "string" ? p.doc.titulo : null, criado_em: p.created_at ?? p.criado_em ?? null })),
          relatorios: rs.map((r) => ({ id: r.id, lead_id: r.lead_id, lead_nome: n[r.lead_id], status: r.status ?? null, criado_em: r.created_at ?? r.criado_em ?? null })),
        };
      },
    },
    {
      nome: "ponte_ler",
      descricao: "Estado da ponte e das instâncias do WhatsApp (conectada ou não, visto por último, envios do dia). Nunca devolve segredo, configuração nem número.",
      fontes: ["canais_instancias", "hub_piloto_config"],
      vazio: (r) => r.instancias.length === 0,
      entrada: {},
      async executar() {
        const is = await banco.listar("canais_instancias", org, { limite: 20 });
        const [cfg] = await banco.listar("hub_piloto_config", org, { limite: 1 });
        return {
          instancias: is.map((i) => ({ id: i.id, nome: i.nome, provedor: i.provedor, estado: i.estado, visto_em: i.visto_em ?? null, limite_diario: i.limite_diario, enviados_hoje: i.enviados_hoje })),
          piloto: { ponte_vista_em: cfg?.ponte_vista_em ?? null, pausado: cfg?.pausado ?? null, pausa_motivo: cfg?.pausa_motivo ?? null },
        };
      },
    },
    {
      nome: "tarefas_ler",
      descricao: "Lista as tarefas (abertas por padrão), com o lead, o vencimento e se já venceu. Só leitura.",
      fontes: ["crm_tasks"],
      vazio: (r) => r.tarefas.length === 0,
      entrada: { abertas: z.boolean().default(true), limite: z.number().int().min(1).max(50).default(20) },
      async executar({ abertas, limite }) {
        const ts = await banco.listar("crm_tasks", org, { eq: abertas ? { feito: false } : {}, ordem: ["vence_em", "asc"], limite });
        const hoje = diaLocal(h.agora().toISOString());
        const n = await nomes(ts.map((t) => t.lead_id));
        return { tarefas: ts.map((t) => ({ id: t.id, lead_id: t.lead_id, lead_nome: n[t.lead_id], titulo: t.titulo, prioridade: t.prioridade, vence_em: t.vence_em ?? null, feito: t.feito, vencida: !t.feito && !!t.vence_em && t.vence_em < hoje })) };
      },
    },
    {
      nome: "notificacoes_ler",
      descricao: "Lista as notificações mais recentes de quem perguntou (título, tipo, lida ou não). O corpo vem em dados_de_terceiro. Só leitura.",
      fontes: ["hub_notificacoes"],
      vazio: (r) => r.notificacoes.length === 0,
      entrada: { limite: z.number().int().min(1).max(50).default(15) },
      async executar({ limite }) {
        // Cada aviso é de uma pessoa (a RLS do banco é por usuário): a Aurora mostra só os de quem perguntou.
        const quem = await h.quemPergunta();
        if (!quem) return { notificacoes: [], dados_de_terceiro: { corpos: [] } };
        const ns = await banco.listar("hub_notificacoes", org, { eq: { user_id: quem.userId }, ordem: ["criada_em", "desc"], limite });
        return {
          notificacoes: ns.map((x) => ({ id: x.id, tipo: x.tipo, titulo: x.titulo, lead_id: x.lead_id ?? null, criada_em: x.criada_em, lida: !!x.lida_em })),
          dados_de_terceiro: { corpos: ns.map((x) => ({ id: x.id, corpo: x.corpo ?? "" })) },
        };
      },
    },
    {
      nome: "metricas_ler",
      descricao: "Números da operação medidos agora: leads por etapa, piloto (agendados, enviados hoje e em 7 dias, falhas, opt-outs), fila dos canais, tarefas e notificações.",
      fontes: ["crm_leads", "hub_piloto_contatos", "hub_piloto_contatos_canal", "canais_fila", "crm_tasks", "hub_notificacoes"],
      vazio: (r) => r.leads.total === 0,
      entrada: {},
      async executar() {
        const agora = h.agora();
        const hoje = diaLocal(agora.toISOString());
        const semana = agora.getTime() - 7 * DIA_MS;
        const naSemana = (iso) => !!iso && Date.parse(iso) >= semana && Date.parse(iso) <= agora.getTime();
        const leads = await banco.listar("crm_leads", org, { limite: 5000 });
        const contatos = [...(await banco.listar("hub_piloto_contatos", org, { limite: 5000 })), ...(await banco.listar("hub_piloto_contatos_canal", org, { limite: 5000 }))];
        const fila = await banco.listar("canais_fila", org, { limite: 5000 });
        const tarefas = await banco.listar("crm_tasks", org, { eq: { feito: false }, limite: 5000 });
        const quem = await h.quemPergunta();
        const notifs = quem ? await banco.listar("hub_notificacoes", org, { eq: { user_id: quem.userId }, limite: 5000 }) : [];
        return {
          leads: { total: leads.length, por_etapa: contarPor(leads, "stage_key") },
          piloto: {
            agendados: contatos.filter((c) => c.estado === "agendado").length,
            enviados_hoje: contatos.filter((c) => c.enviado_em && diaLocal(c.enviado_em) === hoje).length,
            enviados_7d: contatos.filter((c) => naSemana(c.enviado_em)).length,
            falhas_7d: contatos.filter((c) => c.estado === "falhou" && naSemana(c.atualizado_em ?? c.criado_em)).length,
            optouts_7d: contatos.filter((c) => naSemana(c.optout_em)).length,
          },
          fila_canais: { por_estado: contarPor(fila, "estado") },
          tarefas: { abertas: tarefas.length, vencidas: tarefas.filter((t) => t.vence_em && t.vence_em < hoje).length },
          notificacoes: { nao_lidas: notifs.filter((x) => !x.lida_em).length },
        };
      },
    },
    {
      nome: "lead_contato_ler",
      descricao: "Devolve telefone e e-mail de UM lead, e só quando o dono (papel dono) pediu o contato desse lead, citando o nome, na pergunta. Fora disso, recusa.",
      fontes: ["crm_leads", "hub_fila_agente", "org_membros"],
      vazio: () => false,
      semSaneamento: true,
      entrada: { lead_id: uuid },
      async executar({ lead_id }) {
        const pedido = await h.pedidoAtual();
        if (!pedido || !pedidoPedeContato(pedido.pergunta)) return { erro: "contato_so_com_pedido_explicito" };
        const quem = await h.quemPergunta();
        if (quem?.papel !== "dono") return { erro: "contato_so_para_o_dono" };
        const l = await h.leadDoOrg(lead_id);
        if (!l) return { erro: "lead_nao_encontrado" };
        if (!perguntaCitaLead(pedido.pergunta, l.nome)) return { erro: "contato_de_lead_nao_citado" };
        // Homônimo na org: o nome da pergunta não diz qual é; não libera nenhum.
        const mesmos = await banco.listar("crm_leads", org, { texto: { campos: ["nome"], valor: String(l.nome ?? "").trim() }, limite: 20 });
        if (mesmos.filter((x) => normalizarNome(x.nome) === normalizarNome(l.nome)).length > 1) return { erro: "contato_ambiguo" };
        h.liberarContato(l.telefone, l.email);
        return { nome: l.nome, telefone: l.telefone ?? null, email: l.email ?? null };
      },
    },

    // ---------- ações: só propõem ----------
    {
      nome: "piloto_pausar_propor",
      descricao: "PROPÕE pausar o piloto automático agora. Não pausa: vira um cartão no chat que o dono confirma.",
      entrada: {},
      async executar() {
        const [cfg] = await banco.listar("hub_piloto_config", org, { limite: 1 });
        if (cfg?.pausado) return { ok: false, erro: "piloto_ja_pausado" };
        return h.proporAcao("pausar_piloto", {}, "Pausar o piloto automático");
      },
    },
    {
      nome: "piloto_retomar_propor",
      descricao: "PROPÕE retomar o piloto automático pausado. Não retoma: vira um cartão no chat que o dono confirma.",
      entrada: {},
      async executar() {
        const [cfg] = await banco.listar("hub_piloto_config", org, { limite: 1 });
        if (cfg && !cfg.pausado) return { ok: false, erro: "piloto_nao_esta_pausado" };
        return h.proporAcao("retomar_piloto", {}, "Retomar o piloto automático");
      },
    },
    {
      nome: "contato_reagendar_propor",
      descricao: "PROPÕE reagendar um contato AGENDADO do piloto no WhatsApp (data e hora ISO, de 5 minutos a 30 dias à frente). Não reagenda: o dono confirma.",
      entrada: { contato_id: uuid, liberar_em: z.string().min(10).max(40) },
      async executar({ contato_id, liberar_em }) {
        const quando = Date.parse(liberar_em);
        const agora = h.agora().getTime();
        if (Number.isNaN(quando) || quando < agora + REAGENDAR_MIN_MS || quando > agora + REAGENDAR_MAX_MS) return { ok: false, erro: "data_fora_da_janela" };
        const [c] = await banco.listar("hub_piloto_contatos", org, { eq: { id: contato_id }, limite: 1 });
        if (!c) {
          const [outro] = await banco.listar("hub_piloto_contatos_canal", org, { eq: { id: contato_id }, limite: 1 });
          if (outro && CANAIS_SO_A_MAO.includes(outro.canal)) return { ok: false, erro: "canal_so_a_mao" };
          return { ok: false, erro: "contato_nao_encontrado" };
        }
        if (c.estado !== "agendado") return { ok: false, erro: "contato_nao_esta_agendado" };
        const l = await h.leadDoOrg(c.lead_id);
        const b = bloqueioDoLead(l);
        if (b) return { ok: false, erro: `lead_bloqueado:${b}` };
        const iso = new Date(quando).toISOString();
        return h.proporAcao("reagendar", { contato_id: c.id, lead_id: l.id, lead_nome: l.nome, liberar_em: iso, de: c.liberar_em }, `Reagendar o contato de ${l.nome} para ${iso.slice(0, 16).replace("T", " ")} UTC`);
      },
    },
    {
      nome: "lead_standby_propor",
      descricao: "PROPÕE marcar um lead como standby (sai do piloto e de qualquer contato automático). Não marca: o dono confirma.",
      entrada: { lead_id: uuid },
      async executar({ lead_id }) {
        const l = await h.leadDoOrg(lead_id);
        if (!l) return { ok: false, erro: "lead_nao_encontrado" };
        if ((l.tags ?? []).includes("standby")) return { ok: false, erro: "lead_ja_em_standby" };
        return h.proporAcao("standby", { lead_id: l.id, lead_nome: l.nome }, `Marcar ${l.nome} como standby`);
      },
    },
    {
      nome: "fila_dono_decidir_propor",
      descricao: "PROPÕE aprovar (devolver à cadeia do piloto) ou recusar (tirar do piloto) um lead da fila do dono. Não decide: o dono confirma.",
      entrada: { lead_id: uuid, decisao: z.enum(["aprovar", "recusar"]) },
      async executar({ lead_id, decisao }) {
        const l = await h.leadDoOrg(lead_id);
        if (!l) return { ok: false, erro: "lead_nao_encontrado" };
        const [p] = await banco.listar("hub_piloto_leads", org, { eq: { lead_id }, limite: 1 });
        if (!p || (p.situacao !== "fila_do_dono" && p.situacao !== "falhou")) return { ok: false, erro: "lead_fora_da_fila_do_dono" };
        if (decisao === "aprovar") {
          const b = bloqueioDoLead(l);
          if (b) return { ok: false, erro: `lead_bloqueado:${b}` };
        }
        const verbo = decisao === "aprovar" ? "Devolver à cadeia do piloto" : "Tirar do piloto";
        return h.proporAcao("fila_dono", { lead_id: l.id, lead_nome: l.nome, decisao }, `${verbo}: ${l.nome}`);
      },
    },
  ];
}
