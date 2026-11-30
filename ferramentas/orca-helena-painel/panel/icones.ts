// Ícones de traço, desenhados aqui: nada de fora do pacote.
import { h, type No } from './h.ts'

const TRACOS = {
  balao: 'M4 5h16v11H9l-5 4z M8 9.5h8 M8 12.5h5',
  pessoas: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M2.5 20c.5-3.8 3-6 6.5-6s6 2.200 6.5 6 M16 4.500a3.200 3.200 0 0 1 0 6.200 M18 14.500c2 .8 3.200 2.700 3.500 5.500',
  alvo: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 16.500a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9z M12 12.200v-.4',
  camadas: 'M12 3l9 5-9 5-9-5z M3 12.500l9 5 9-5 M3 16.500l9 5 9-5',
  cifrao: 'M12 3v18 M16.500 7c-.8-1.500-2.500-2.200-4.500-2.200-2.600 0-4.300 1.300-4.300 3.300 0 4.800 9.100 2.600 9.100 7.600 0 2.200-1.900 3.500-4.700 3.500-2.200 0-4.100-.9-4.900-2.600',
  sino: 'M6 16v-5a6 6 0 0 1 12 0v5l1.500 2h-15z M10 21h4',
  atualizar: 'M20 11a8 8 0 0 0-14.5-4L4 9 M4 4v5h5 M4 13a8 8 0 0 0 14.5 4L20 15 M20 20v-5h-5',
  calendario: 'M4 6h16v15H4z M4 10.500h16 M8 3v5 M16 3v5',
  busca: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M16 16l5 5',
  corrente: 'M10 14l4-4 M8.500 11l-3 3a3.500 3.500 0 0 0 5 5l3-3 M15.500 13l3-3a3.500 3.500 0 0 0-5-5l-3 3',
  camera: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M17 7.200v-.2',
  robo: 'M5 9h14v10H5z M12 5v4 M12 4.800v-.3 M9 13v1 M15 13v1 M2.500 13v3 M21.500 13v3',
  pessoa: 'M12 11.500a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4.500 21c.5-4.200 3.500-6.500 7.500-6.500s7 2.300 7.500 6.500',
  etiqueta: 'M3.500 4.500h8l9 9-7.500 7.500-9.500-9.500z M8 9v-.2',
  maisPessoa: 'M10 11.500a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M3 21c.5-4.200 3.300-6.500 7-6.500 1.700 0 3.200.5 4.400 1.400 M18.500 14v6 M15.500 17h6',
  prancheta: 'M8 5H5.500v16h13V5H16 M8.500 3.500h7v3.500h-7z M8.500 13.500l2.500 2.500 4.500-5',
  proibido: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M5.800 5.800l12.4 12.4',
  externo: 'M13 5h6v6 M19 5l-8.500 8.500 M17 14v5H5V7h5',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 11v5.500 M12 7.800v-.2'
} as const

export type Icone = keyof typeof TRACOS

export const icone = (nome: Icone, tamanho = 20): No =>
  h('svg', { viewBox: '0 0 24 24', width: tamanho, height: tamanho, class: 'ic', 'aria-hidden': 'true' },
    h('path', { d: TRACOS[nome] }))

export const selado = (nome: Icone, classe = ''): No => h('span', { class: `quadro ${classe}`.trim() }, icone(nome))
