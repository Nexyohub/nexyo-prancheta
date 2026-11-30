// Blocos 1, H, 9, 10, 11 e 12 da direção. Nome e mensagem de lead entram só como texto puro.
import type { Conversa, Dashboard, Resumo } from '../src/protocol.ts'
import { CANAIS, cartelas, ENTREGAS, ESTADOS, estadoDe, filtrar, ha, hora, horaComSegundos, idade, iniciais, linhaDas24h, num, parteDe, semEnvio } from '../src/rotulos.ts'
import { cartao, link, PAGINA, recolhido, selo, semDado, tabela, type Status } from './comum.ts'
import { estaVelho, type Acoes, type Estado } from './estado.ts'
import { h, type No } from './h.ts'
import { icone, selado, type Icone } from './icones.ts'

const HUB = 'https://nexyo.mateusfb.com/crm/caixa/'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const VISIVEIS = 5

const opcoes = (lista: [string, string][]) => lista.map(([value, rotulo]) => h('option', { value }, rotulo))

export function cabecalho(e: Estado, a: Acoes, agora: number): No {
  const d = e.dados
  const velho = estaVelho(e, agora)
  const alarme = d?.resumo.alarme.quantidade ?? 0
  const leitura = e.falha
    ? `– sem leitura${d ? ` desde ${horaComSegundos(d.geradoEm)}` : ''}`
    : !d ? '– lendo' : velho ? `– lido ${horaComSegundos(d.geradoEm)}` : `● ao vivo · lido ${horaComSegundos(d.geradoEm)}`
  return h('header', { class: 'cabecalho', id: 'cabecalho' },
    h('div', { class: 'marca' },
      h('h1', null, 'Hub da Helena'),
      h('p', { class: 'suave' }, 'Atendimento · Conversão · Inteligência Comercial'),
      e.semToken ? null : h('p', { class: 'leitura' },
        h('span', { class: !e.falha && d && !velho ? 'vivo' : 'fraco' }, leitura), h('span', { class: 'fraco' }, 'só leitura'))),
    e.semToken ? null : h('div', { class: 'comandos' },
      h('label', { class: 'campo periodo' }, icone('calendario', 16),
        h('select', { 'aria-label': 'Período', 'data-k': 'periodo', value: e.periodo, onchange: (ev) => a.periodo(ev.target.value) },
          opcoes([['hoje', 'Hoje'], ['7', 'Últimos 7 dias'], ['30', 'Últimos 30 dias']]))),
      link('Abrir dashboard completo', PAGINA, a.abrir, 'dashboard')),
    e.semToken ? null : h('div', { class: 'botoes' },
      h('button', {
        type: 'button', class: 'redondo', 'data-k': 'sino', onclick: () => a.irPara('conversas'),
        'aria-label': alarme ? `${alarme} sem resposta há mais de 5 min: ver` : 'Nenhum aviso de lead sem resposta: ver atendimentos'
      }, icone('sino'), alarme ? h('b', { class: 'bolinha' }, num(alarme)) : null),
      h('button', { type: 'button', class: 'redondo', 'data-k': 'atualizar', 'aria-label': 'Atualizar agora', onclick: () => a.atualizar() }, icone('atualizar'))))
}

/** "Agora" e "24 h", sempre rotulados. Com leitura falha ou velha, o "Agora" não se afirma. */
export function agoraE24h(r: Resumo, e: Estado, a: Acoes, agora: number): No {
  const duvida = !!e.falha || estaVelho(e, agora)
  const al = r.alarme
  const parado = !duvida && al.quantidade > 0
  const dia = linhaDas24h(r.atual, r.anterior)
  return h('div', { class: 'faixa-h', id: 'agora' },
    duvida
      ? h('p', { class: 'cartao linha-h' }, '– Agora: não dá para saber')
      : parado
        ? h('p', { class: `cartao linha-h problema${e.animar ? ' pulsa' : ''}` },
            `✕ Agora: ${al.quantidade} ${al.quantidade === 1 ? 'lead' : 'leads'} sem resposta há mais de 5 min${al.maisAntigoEm ? ` · o mais antigo ${ha(al.maisAntigoEm, agora)}` : ''} · `,
            h('button', { type: 'button', class: 'link', 'data-k': 'ver-alarme', onclick: () => a.irPara('conversas') }, 'ver ›'))
        : h('p', { class: 'cartao linha-h ok' }, '✓ Agora: nenhum lead sem resposta há mais de 5 min'),
    h('p', { class: `cartao linha-h${dia.tom === 'danger' ? ' problema' : ''}` }, dia.texto))
}

export function alertas(d: Dashboard): No | null {
  if (!d.alertas.length && !d.cortado) return null
  return h('ul', { class: 'alertas', id: 'alertas' },
    d.alertas.map((x) => h('li', null, h('b', null, `⚠ ${x.titulo}: `), x.detalhe)),
    d.cortado ? h('li', null, h('b', null, '⚠ Leitura parcial: '), 'há mais registros do que o Hub lê de uma vez; os números são um mínimo.') : null)
}

function seloDaConversa(c: Conversa, duvida: boolean, agora: number): No {
  if (c.alarme) return duvida ? selo('neutro', 'estava parada') : selo('problema', 'sem resposta')
  const estado = c.tarefa?.estado ?? 'sem_tarefa'
  if (estado === 'respondida') return selo(duvida ? 'neutro' : 'ok', 'Respondida')
  if (estado === 'humano') return selo('atencao', 'Com a equipe')
  if (estado === 'pendente' && c.tarefa?.liberarEm) {
    const falta = Math.ceil((Date.parse(c.tarefa.liberarEm) - agora) / 60_000)
    return selo('neutro', falta > 0 ? `responde em ${falta} min` : 'Pendente')
  }
  return selo('neutro', estadoDe(estado)[0])
}

function linhaDeConversa(c: Conversa, e: Estado, a: Acoes, agora: number): No {
  const aberta = e.abertas.includes(c.id)
  const duvida = !!e.falha || estaVelho(e, agora)
  return h('li', { class: `conversa${c.alarme && !duvida ? ' alarme' : ''}${e.novas.includes(c.id) && e.animar ? ' mudou' : ''}` },
    h('button', { type: 'button', class: 'conversa-linha', 'data-k': `conv-${c.id}`, 'aria-expanded': String(aberta), onclick: () => a.alternar(c.id) },
      h('span', { class: 'avatar', 'aria-hidden': 'true' }, iniciais(c.nome)),
      h('span', { class: 'conversa-texto' },
        h('span', { class: 'faixa-linha' },
          h('span', { class: 'conversa-quem' }, h('strong', null, c.nome), h('span', { class: 'fraco' }, CANAIS[c.canal])),
          h('span', { class: 'fraco quando' }, idade(c.doLead.em, agora))),
        h('span', { class: 'faixa-linha' }, h('span', { class: 'previa' }, c.doLead.texto), seloDaConversa(c, duvida, agora)))),
    aberta ? h('div', { class: 'bolhas' },
      h('p', { class: 'bolha-lead' }, h('span', null, c.doLead.texto), h('small', null, `Lead · ${hora(c.doLead.em)}`)),
      c.enviadas.map((b) => h('p', { class: 'bolha-helena' }, h('span', null, b.texto),
        h('small', { class: b.entrega === 'falhou' ? 'desce' : '' }, `Helena · ${hora(b.em)} · ${ENTREGAS[b.entrega]?.[0] ?? b.entrega}${b.erro ? ` (${b.erro})` : ''}`))),
      c.enviadas.length === 0 ? h('p', { class: 'fraco' }, semEnvio(c)) : c.tarefa?.motivo ? h('p', { class: 'fraco' }, `Motivo: ${c.tarefa.motivo}`) : null,
      UUID.test(c.id) ? link('Abrir no Hub', HUB + c.id, a.abrir, `hub-${c.id}`) : null) : null)
}

/** A lista é redesenhada sozinha enquanto a pessoa digita na busca. */
export function listaDeConversas(e: Estado, a: Acoes, agora: number): No {
  const d = e.dados!
  const filtradas = filtrar(d.conversas, { estado: e.filtroEstado, canal: e.filtroCanal, busca: e.busca })
    .slice().sort((x, y) => Number(y.alarme) - Number(x.alarme) || Date.parse(y.doLead.em) - Date.parse(x.doLead.em))
  const mostradas = e.verTodas ? filtradas : filtradas.slice(0, VISIVEIS)
  return h('div', { id: 'lista' },
    d.conversas.length === 0 ? h('p', { class: 'fraco' }, e.falha ? '– sem leitura das conversas' : 'Nenhuma mensagem de lead nas últimas 24 h')
      : filtradas.length === 0 ? h('p', { class: 'fraco' }, 'Nada com esse filtro') : null,
    h('ul', { class: 'conversas' }, mostradas.map((c) => linhaDeConversa(c, e, a, agora))),
    filtradas.length > VISIVEIS
      ? h('button', { type: 'button', class: 'link', 'data-k': 'ver-todas', onclick: () => a.verTodas() }, e.verTodas ? 'ver menos' : `ver todas (${filtradas.length}) ›`)
      : null,
    d.cortado ? h('p', { class: 'fraco' }, 'há mais conversas, no Hub') : null)
}

export function atendimentos(e: Estado, a: Acoes, agora: number): No {
  const vivo = !e.falha && !estaVelho(e, agora)
  return cartao({ id: 'conversas', class: 'b-conversas', tabindex: -1 }, 'Atendimentos em tempo real', vivo ? h('span', { class: 'selo selo-ok' }, '● Ao vivo') : null,
    h('div', { class: 'filtros' },
      h('label', { class: 'campo busca' }, icone('busca', 16),
        h('input', {
          type: 'search', placeholder: 'Buscar por nome', 'aria-label': 'Buscar por nome', 'data-k': 'busca', value: e.busca,
          oninput: (ev) => a.buscar(ev.target.value, !!ev.isComposing), oncompositionend: (ev) => a.buscar(ev.target.value, false)
        })),
      h('select', { class: 'campo', 'aria-label': 'Estado', 'data-k': 'f-estado', value: e.filtroEstado, onchange: (ev) => a.filtrar('filtroEstado', ev.target.value) },
        opcoes([['todos', 'Todos os estados'], ['alarme', 'Sem resposta há mais de 5 min'], ...Object.entries(ESTADOS).map(([v, [r]]): [string, string] => [v, r])])),
      h('select', { class: 'campo', 'aria-label': 'Canal', 'data-k': 'f-canal', value: e.filtroCanal, onchange: (ev) => a.filtrar('filtroCanal', ev.target.value) },
        opcoes([['todos', 'Os dois canais'], ['whatsapp', 'WhatsApp'], ['instagram', 'Instagram']]))),
    listaDeConversas(e, a, agora))
}

const SITUACOES: Record<Dashboard['servicos'][number]['situacao'], [Status, string]> = {
  ok: ['ok', 'Online'], atencao: ['atencao', 'Atenção'], parado: ['problema', 'Parado'], sem_dado: ['neutro', 'Sem dado']
}
const ICONES_SERVICO: Record<string, Icone> = { Helena: 'pessoa', 'Ponte do WhatsApp': 'corrente', Instagram: 'camera', 'Agente do Hub': 'robo', Filas: 'camadas' }

export function servicos(d: Dashboard, e: Estado, agora: number): No {
  const duvida = !!e.falha || estaVelho(e, agora)
  return cartao({ id: 'servicos', class: 'b-servicos' }, 'Agentes e infraestrutura', null,
    h('ul', { class: 'linhas servicos' }, d.servicos.map((s) => {
      let [status, palavra] = SITUACOES[s.situacao] ?? SITUACOES.sem_dado
      let detalhe = s.detalhe
      // O Hub só olha o sinal do processo da ponte, não o estado da instância: sinal não é "Online".
      if (s.nome === 'Ponte do WhatsApp' && s.situacao === 'ok') [status, palavra, detalhe] = ['neutro', 'Não conferido', 'Processo dando sinal']
      if (duvida && status === 'ok') [status, palavra] = ['neutro', 'Sem leitura']
      return h('li', null,
        selado(ICONES_SERVICO[s.nome] ?? 'robo', 'circulo'),
        h('span', { class: 'quem' }, h('strong', null, s.nome), h('small', null, detalhe)),
        h('span', { class: 'estado' }, selo(status, palavra), s.vistoEm ? h('small', null, ha(s.vistoEm, agora)) : null))
    })))
}

const ICONES_ATIVIDADE: Record<string, Icone> = { rodada: 'alvo', tarefa: 'prancheta', descadastro: 'proibido', lead: 'maisPessoa' }

export function atividades(d: Dashboard, a: Acoes, agora: number): No {
  return cartao({ id: 'atividades', class: 'b-atividades' }, 'Atividades recentes', link('Ver todas', PAGINA, a.abrir, 'atividades-todas'),
    d.atividades.length === 0 ? h('p', { class: 'fraco' }, '– nada registrado ainda') : null,
    h('ol', { class: 'tempo' }, d.atividades.slice(0, 6).map((x) =>
      h('li', null,
        selado(ICONES_ATIVIDADE[x.tipo] ?? 'info', 'circulo'),
        h('span', { class: 'quem' }, h('strong', null, x.titulo), x.detalhe ? h('small', null, x.detalhe) : null),
        h('small', { class: 'fraco' }, ha(x.em, agora))))))
}

export const painelIndisponivel = (motivo: string): No => semDado({ id: 'sem-painel', class: 'b-sem-painel' }, 'Dashboard indisponível', motivo)

/** Doze blocos de 2 h, somando de duas em duas horas. */
export const blocosDe2h = (horas: Resumo['horas']) =>
  Array.from({ length: Math.ceil(horas.length / 2) }, (_, i) => {
    const par = horas.slice(i * 2, i * 2 + 2)
    return { inicio: par[0].inicio, lead: par.reduce((t, x) => t + x.lead, 0), helena: par.reduce((t, x) => t + x.helena, 0) }
  })

function mais24hCorpo(r: Resumo, agora: number): No[] {
  const blocos = blocosDe2h(r.horas)
  const maior = Math.max(1, ...blocos.flatMap((b) => [b.lead, b.helena]))
  const nivel = (v: number) => (v ? Math.max(1, Math.round((v / maior) * 20)) : 0)
  const f = r.funil
  const falta = r.proximaLiberacaoEm ? Math.ceil((Date.parse(r.proximaLiberacaoEm) - agora) / 60_000) : null
  return [
    h('ul', { class: 'seis' }, cartelas(r.atual, r.anterior).map((c) =>
      h('li', null, h('span', { class: 'suave' }, c.rotulo), h('strong', null, c.valor),
        h('small', { class: c.tom === 'danger' ? 'desce' : c.tom === 'success' ? 'sobe' : 'fraco' }, c.comparacao)))),
    h('div', { class: 'sub' }, h('h3', null, 'Funil de 24 h'),
      h('ul', { class: 'linhas' }, ([['Entrou', f.entrou], ['Respondida pela Helena', f.respondida], ['Conversa seguiu (lead voltou)', f.seguiu], ['Reunião ou fechamento', f.fechou]] as const)
        .map(([nome, n], i) => h('li', null, h('span', null, nome), h('strong', null, i ? `${num(n)} · ${parteDe(n, f.entrou)}` : num(n))))),
      h('ul', { class: 'linhas' }, r.canais.map((c) =>
        h('li', null, h('span', null, CANAIS[c.canal]), h('strong', null, `${c.conversas} ${c.conversas === 1 ? 'conversa' : 'conversas'} · ${c.respondidas} ${c.respondidas === 1 ? 'respondida' : 'respondidas'}`))))),
    h('div', { class: 'sub' }, h('h3', null, 'Mensagens em blocos de 2 h'),
      h('ul', { class: 'legenda em-linha' }, h('li', null, h('i', { class: 'ponto s3' }), 'Lead'), h('li', null, h('i', { class: 'ponto s1' }), 'Helena'), h('li', { class: 'fraco' }, `maior = ${maior}`)),
      h('div', { class: 'colunas', 'aria-hidden': 'true' }, blocos.map((b) =>
        h('div', null, h('i', { class: `col s3 n${nivel(b.lead)}` }), h('i', { class: `col s1 n${nivel(b.helena)}` })))),
      h('div', { class: 'eixo-x', 'aria-hidden': 'true' }, h('span', null, blocos[0] ? hora(blocos[0].inicio) : ''), h('span', null, blocos[6] ? hora(blocos[6].inicio) : ''), h('span', null, 'agora')),
      tabela('Mensagens em blocos de 2 h', ['A partir de', 'Lead', 'Helena'], blocos.filter((b) => b.lead || b.helena).map((b) => [hora(b.inicio), b.lead, b.helena]), 'Sem mensagem em 24 h')),
    h('div', { class: 'sub' }, h('h3', null, 'Estado das tarefas'),
      h('ul', { class: 'linhas' }, r.estados.map((x) => h('li', null, h('span', null, estadoDe(x.estado)[0]), h('strong', null, num(x.quantidade))))),
      h('h3', null, 'Motivos de não envio'),
      r.naoEnviou.length
        ? h('ul', { class: 'linhas' }, r.naoEnviou.map((m) => h('li', null, h('span', null, m.motivo), h('strong', null, `${m.quantidade}x`))))
        : h('p', { class: 'fraco' }, 'Nenhum envio barrado em 24 h.'),
      falta === null ? null : h('p', { class: 'suave' }, falta > 0 ? `Próxima pendente libera em ${falta} min` : 'Próxima pendente já pode sair'))
  ]
}

export const mais24h = (r: Resumo, e: Estado, a: Acoes, agora: number): No =>
  h('section', { id: 'mais', class: 'cartao b-mais' },
    recolhido('mais', 'Mais das últimas 24 h', e.abertas, a.alternar, () => mais24hCorpo(r, agora), 'grande'))
