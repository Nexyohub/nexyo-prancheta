/**
 * O conjunto de ícones.
 *
 * A régua, tirada da marca: grade de 24, traço 1,5 (o mesmo dos planos), juntas arredondadas,
 * pontas retas, `currentColor` sempre. O desenho fica dentro de um quadrado óptico de 18 no
 * meio dos 24, então ícone e texto de 14px alinham pela altura de x sem ajuste caso a caso.
 *
 * TRÊS FORMAS DE TINTA, e só três: contorno (o padrão), preenchido (`CHEIOS`, para o glifo que
 * SÓ existe como massa: tocar, pausar, marcador) e o ponto de ênfase (`PONTOS`, onde o desenho
 * precisa de um pingo que o traço não faz). Meio-tom, duas espessuras no mesmo ícone e
 * preenchimento parcial estão fora: é o mesmo motivo de o sistema não ter cinza cromático.
 *
 * MARCA DE TERCEIRO NÃO ENTRA. A do GitHub saiu daqui porque a 24px com traço de 1,5 ela não
 * se reconhece, e marca alheia mal desenhada é pior que marca nenhuma; no lugar dela existe
 * `repositorio`, que é um glifo de ramo. A do Instagram fica porque é geometria simples
 * (retângulo arredondado, círculo e ponto) e sobrevive ao traço fino.
 */

export const ICONES = {
  // ── marca e forma ─────────────────────────────────────────────────────────
  losango: "M12 5 L21 12 L12 19 L3 12 Z",
  "losango-vazio": "M12 5 L21 12 L12 19 L3 12 Z",
  pilha: "M12 13 L20 17 L12 21 L4 17 Z M12 7 L20 11 L12 15 L4 11 Z M12 1.5 L20 5.5 L12 9.5 L4 5.5 Z",
  quadrado: "M4 4 H20 V20 H4 Z",
  circulo: "M21 12 A9 9 0 1 1 3 12 A9 9 0 1 1 21 12 Z",
  triangulo: "M12 3 L21 20 H3 Z",

  // ── direção ───────────────────────────────────────────────────────────────
  "seta-direita": "M3 12 H21 M14 5 L21 12 L14 19",
  "seta-esquerda": "M21 12 H3 M10 5 L3 12 L10 19",
  "seta-cima": "M12 21 V3 M5 10 L12 3 L19 10",
  "seta-baixo": "M12 3 V21 M5 14 L12 21 L19 14",
  "seta-diagonal": "M6 18 L18 6 M8 6 H18 V16",
  "chevron-direita": "M9 4 L17 12 L9 20",
  "chevron-esquerda": "M15 4 L7 12 L15 20",
  "chevron-cima": "M4 15 L12 7 L20 15",
  "chevron-baixo": "M4 9 L12 17 L20 9",
  primeira: "M18 5 L11 12 L18 19 M6 5 V19",
  ultima: "M6 5 L13 12 L6 19 M18 5 V19",
  desfazer: "M9 6 L4 11 L9 16 M4 11 H14 A6 6 0 0 1 20 17 V19",
  refazer: "M15 6 L20 11 L15 16 M20 11 H10 A6 6 0 0 0 4 17 V19",
  atualizar: "M20 5 V11 H14 M4 19 V13 H10 M19.6 14 A8 8 0 0 1 5.2 16.8 M4.4 10 A8 8 0 0 1 18.8 7.2",
  sincronizar: "M4 10 A8 8 0 0 1 18.4 7 M20 14 A8 8 0 0 1 5.6 17 M18.5 2.5 V7 H14 M5.5 21.5 V17 H10",
  expandir: "M4 10 V4 H10 M20 14 V20 H14 M4 4 L10 10 M20 20 L14 14",
  recolher: "M10 4 V10 H4 M14 20 V14 H20 M3 3 L10 10 M21 21 L14 14",
  "tela-cheia": "M3 9 V3 H9 M15 3 H21 V9 M21 15 V21 H15 M9 21 H3 V15",
  mover: "M12 3 V21 M3 12 H21 M9 6 L12 3 L15 6 M9 18 L12 21 L15 18 M6 9 L3 12 L6 15 M18 9 L21 12 L18 15",
  arrastar: "M8 5 H10 V7 H8 Z M14 5 H16 V7 H14 Z M8 11 H10 V13 H8 Z M14 11 H16 V13 H14 Z M8 17 H10 V19 H8 Z M14 17 H16 V19 H14 Z",

  // ── interface ─────────────────────────────────────────────────────────────
  menu: "M3 6 H21 M3 12 H21 M3 18 H21",
  fechar: "M5 5 L19 19 M19 5 L5 19",
  mais: "M12 4 V20 M4 12 H20",
  menos: "M4 12 H20",
  conferido: "M3 13 L9 19 L21 5",
  opcoes: "M4 11 H6 V13 H4 Z M11 11 H13 V13 H11 Z M18 11 H20 V13 H18 Z",
  "opcoes-vertical": "M11 4 H13 V6 H11 Z M11 11 H13 V13 H11 Z M11 18 H13 V20 H11 Z",
  grade: "M4 4 H10 V10 H4 Z M14 4 H20 V10 H14 Z M4 14 H10 V20 H4 Z M14 14 H20 V20 H14 Z",
  lista: "M3 6 H5 M9 6 H21 M3 12 H5 M9 12 H21 M3 18 H5 M9 18 H21",
  "barra-lateral": "M3 4 H21 V20 H3 Z M9 4 V20",
  colunas: "M3 4 H21 V20 H3 Z M12 4 V20",
  filtrar: "M3 5 H21 L14 13 V20 L10 18 V13 Z",
  ordenar: "M7 4 V20 M4 17 L7 20 L10 17 M17 20 V4 M14 7 L17 4 L20 7",
  busca: "M16 10 A6 6 0 1 1 4 10 A6 6 0 1 1 16 10 Z M14.5 14.5 L21 21",
  externo: "M14 3 H21 V10 M21 3 L11 13 M18 14 V21 H3 V6 H10",
  olho: "M2 12 C6 5.5 18 5.5 22 12 C18 18.5 6 18.5 2 12 Z M15 12 A3 3 0 1 1 9 12 A3 3 0 1 1 15 12 Z",
  "olho-fechado": "M3 4 L21 20 M5.5 7.5 C3.8 8.7 2.7 10.3 2 12 C6 18.5 18 18.5 22 12 C21.3 10.8 20.5 9.7 19.5 8.8 M10 9.5 A3 3 0 0 0 13.6 14.2",

  // ── ação ──────────────────────────────────────────────────────────────────
  editar: "M4 20 H8 L19 9 A2.8 2.8 0 0 0 15 5 L4 16 Z M14 6 L18 10",
  apagar: "M4 6 H20 M9 6 V3 H15 V6 M6 6 L7 21 H17 L18 6 M10 10 V17 M14 10 V17",
  copiar: "M8 8 H21 V21 H8 Z M16 8 V3 H3 V16 H8",
  cortar: "M8 8 L19 19 M16 8 L10 14 M8.5 6 A2.5 2.5 0 1 1 3.5 6 A2.5 2.5 0 1 1 8.5 6 Z M8.5 18 A2.5 2.5 0 1 1 3.5 18 A2.5 2.5 0 1 1 8.5 18 Z",
  anexar: "M17 8 L9.5 15.5 A3 3 0 0 0 13.7 19.7 L20 13.4 A5.5 5.5 0 0 0 12.2 5.6 L6 11.8",
  enviar: "M21 3 L11 13 M21 3 L14 21 L11 13 L3 10 Z",
  compartilhar: "M8 13 L16 17 M16 7 L8 11 M8 12 A3 3 0 1 1 2 12 A3 3 0 1 1 8 12 Z M22 6 A3 3 0 1 1 16 6 A3 3 0 1 1 22 6 Z M22 18 A3 3 0 1 1 16 18 A3 3 0 1 1 22 18 Z",
  baixar: "M12 3 V15 M6 10 L12 16 L18 10 M3 21 H21",
  subir: "M12 21 V9 M6 14 L12 8 L18 14 M3 3 H21",
  imprimir: "M7 9 V3 H17 V9 M7 18 H4 V9 H20 V18 H17 M7 14 H17 V21 H7 Z",
  marcador: "M6 3 H18 V21 L12 16 L6 21 Z",
  etiqueta: "M3 11 L11 3 H20 V12 L12 20 Z",
  favorito: "M12 3 L15 9.5 L22 10.3 L17 15 L18.3 22 L12 18.6 L5.7 22 L7 15 L2 10.3 L9 9.5 Z",

  // ── estado ────────────────────────────────────────────────────────────────
  alerta: "M12 3 L22 20 H2 Z M12 10 V14",
  informacao: "M12 21 A9 9 0 1 1 12 3 A9 9 0 1 1 12 21 Z M12 11 V17",
  pergunta: "M12 21 A9 9 0 1 1 12 3 A9 9 0 1 1 12 21 Z M9.3 9.6 A2.8 2.8 0 0 1 14.8 10.3 C14.8 12.3 12 12.4 12 14.6",
  sucesso: "M21 12 A9 9 0 1 1 3 12 A9 9 0 1 1 21 12 Z M8 12.5 L11 15.5 L16.5 9",
  erro: "M21 12 A9 9 0 1 1 3 12 A9 9 0 1 1 21 12 Z M9 9 L15 15 M15 9 L9 15",
  proibido: "M21 12 A9 9 0 1 1 3 12 A9 9 0 1 1 21 12 Z M5.6 5.6 L18.4 18.4",
  carregando: "M12 3 A9 9 0 1 1 3 12",
  sino: "M6 9 A6 6 0 0 1 18 9 C18 15 20 17 20 17 H4 C4 17 6 15 6 9 Z M9.5 20 A2.8 2.8 0 0 0 14.5 20",
  "sino-mudo": "M6 9 A6 6 0 0 1 18 9 C18 15 20 17 20 17 H4 C4 17 6 15 6 9 Z M9.5 20 A2.8 2.8 0 0 0 14.5 20 M3 3 L21 21",
  atividade: "M2 12 H7 L10 5 L14 19 L17 12 H22",
  raio: "M13 2 L4 14 H11 L10 22 L20 10 H13 Z",
  escudo: "M12 3 L20 6 V12 C20 17 16 20 12 21.5 C8 20 4 17 4 12 V6 Z",
  cadeado: "M3 11 H21 V21 H3 Z M7 11 V7 A5 5 0 0 1 17 7 V11",
  "cadeado-aberto": "M3 11 H21 V21 H3 Z M7 11 V7 A5 5 0 0 1 17 7",
  chave: "M20 7 A4 4 0 1 1 12 7 A4 4 0 1 1 20 7 Z M13.2 9.8 L4 19 V21 H7 V19 H9 V17 H11 V15",

  // ── tempo e lugar ─────────────────────────────────────────────────────────
  relogio: "M21 12 A9 9 0 1 1 3 12 A9 9 0 1 1 21 12 Z M12 6 V12 L16.5 14.5",
  historico: "M3.5 10 A9 9 0 1 0 7 4.5 M3 3 V9 H9 M12 7 V12 L15.5 14",
  calendario: "M3 5 H21 V21 H3 Z M3 10 H21 M8 2 V7 M16 2 V7",
  ampulheta: "M6 3 H18 M6 21 H18 M7 3 V7 L12 12 L17 7 V3 M7 21 V17 L12 12 L17 17 V21",
  local: "M12 21 C12 21 19 15 19 10 A7 7 0 0 0 5 10 C5 15 12 21 12 21 Z M14.5 10 A2.5 2.5 0 1 1 9.5 10 A2.5 2.5 0 1 1 14.5 10 Z",
  mundo: "M21 12 A9 9 0 1 1 3 12 A9 9 0 1 1 21 12 Z M3 12 H21 M12 3 C15 6.5 15 17.5 12 21 C9 17.5 9 6.5 12 3 Z",
  bussola: "M21 12 A9 9 0 1 1 3 12 A9 9 0 1 1 21 12 Z M15.5 8.5 L13.5 13.5 L8.5 15.5 L10.5 10.5 Z",

  // ── conteúdo ──────────────────────────────────────────────────────────────
  nota: "M5 3 H15 L19 7 V21 H5 Z M15 3 V7 H19 M9 12 H15 M9 16 H15",
  pasta: "M3 6 H10 L12 9 H21 V19 H3 Z",
  imagem: "M3 4 H21 V20 H3 Z M3 16 L9 11 L13 15 L16 13 L21 17",
  video: "M3 6 H15 V18 H3 Z M15 10 L21 7 V17 L15 14 Z",
  camera: "M3 7 H8 L10 4 H14 L16 7 H21 V19 H3 Z M15.5 13 A3.5 3.5 0 1 1 8.5 13 A3.5 3.5 0 1 1 15.5 13 Z",
  som: "M4 9 H8 L13 5 V19 L8 15 H4 Z M16.5 9.5 A4 4 0 0 1 16.5 14.5",
  mudo: "M4 9 H8 L13 5 V19 L8 15 H4 Z M16 10 L21 15 M21 10 L16 15",
  microfone: "M12 3 A3 3 0 0 1 15 6 V12 A3 3 0 0 1 9 12 V6 A3 3 0 0 1 12 3 Z M5 11 A7 7 0 0 0 19 11 M12 18 V21 M8 21 H16",
  livro: "M4 4 H10 A2 2 0 0 1 12 6 V20 A2 2 0 0 0 10 18 H4 Z M20 4 H14 A2 2 0 0 0 12 6 V20 A2 2 0 0 1 14 18 H20 Z",
  caixa: "M3 7 L12 3 L21 7 V17 L12 21 L3 17 Z M3 7 L12 11 L21 7 M12 11 V21",
  cartao: "M3 5 H21 V19 H3 Z M3 9 H21 M6 15 H10",

  // ── dado ──────────────────────────────────────────────────────────────────
  "grafico-linha": "M3 3 V21 H21 M6 15 L10 10 L14 13 L19 6",
  "grafico-barras": "M3 21 H21 M6 21 V12 M11 21 V6 M16 21 V15",
  "grafico-radar": "M12 2 L21 8 L18 19 H6 L3 8 Z M12 7 L17 10 L15.5 16 H8.5 L7 10 Z",
  tabela: "M3 4 H21 V20 H3 Z M3 9 H21 M9 9 V20 M15 9 V20",
  painel: "M3 4 H10 V11 H3 Z M14 4 H21 V8 H14 Z M14 12 H21 V20 H14 Z M3 15 H10 V20 H3 Z",

  // ── pessoas ───────────────────────────────────────────────────────────────
  pessoa: "M16 7 A4 4 0 1 1 8 7 A4 4 0 1 1 16 7 Z M4 21 A8 8 0 0 1 20 21",
  pessoas: "M14 7 A3.5 3.5 0 1 1 7 7 A3.5 3.5 0 1 1 14 7 Z M2 21 A8.5 8.5 0 0 1 19 21 M17 4.2 A3.5 3.5 0 0 1 17 9.8 M22 20 A6 6 0 0 0 19.5 14.6",
  "adicionar-pessoa": "M13 7 A4 4 0 1 1 5 7 A4 4 0 1 1 13 7 Z M2 21 A7 7 0 0 1 16 21 M17 10 H23 M20 7 V13",
  balao: "M4 5 H20 V16 H12 L7 20 V16 H4 Z",
  baloes: "M3 4 H15 V12 H8 L5 15 V12 H3 Z M9 16 H19 V8 H17.5 M19 16 L21.5 19 V16",
  email: "M3 5 H21 V19 H3 Z M3 6 L12 13 L21 6",
  telefone: "M7 3 H10 L11.5 8 L9 10 A11 11 0 0 0 14 15 L16 12.5 L21 14 V17 A3 3 0 0 1 18 20 A16 16 0 0 1 4 6 A3 3 0 0 1 7 3 Z",
  resposta: "M9 5 L3 11 L9 17 M3 11 H14 A7 7 0 0 1 21 18 V20",
  instagram:
    "M7 3 H17 A4 4 0 0 1 21 7 V17 A4 4 0 0 1 17 21 H7 A4 4 0 0 1 3 17 V7 A4 4 0 0 1 7 3 Z M16 12 A4 4 0 1 1 8 12 A4 4 0 1 1 16 12 Z",

  // ── mídia ─────────────────────────────────────────────────────────────────
  tocar: "M7 4 L20 12 L7 20 Z",
  pausar: "M8 4 H11 V20 H8 Z M13 4 H16 V20 H13 Z",
  parar: "M6 6 H18 V18 H6 Z",
  anterior: "M18 5 L8 12 L18 19 Z M6 5 V19",
  proximo: "M6 5 L16 12 L6 19 Z M18 5 V19",
  repetir: "M4 10 V8 A3 3 0 0 1 7 5 H18 M15 2 L18 5 L15 8 M20 14 V16 A3 3 0 0 1 17 19 H6 M9 22 L6 19 L9 16",
  aleatorio: "M3 6 H7 L17 18 H21 M18 15 L21 18 L18 21 M3 18 H7 L10 14.5 M13.5 9.5 L17 6 H21 M18 3 L21 6 L18 9",

  // ── construção ────────────────────────────────────────────────────────────
  codigo: "M9 7 L4 12 L9 17 M15 7 L20 12 L15 17",
  terminal: "M3 4 H21 V20 H3 Z M7 9 L11 12 L7 15 M13 15 H17",
  repositorio:
    "M6 6 V17 M8 4 A2 2 0 1 1 4 4 A2 2 0 1 1 8 4 Z M8 19 A2 2 0 1 1 4 19 A2 2 0 1 1 8 19 Z M19 7 A2 2 0 1 1 15 7 A2 2 0 1 1 19 7 Z M17 9 V11 A4 4 0 0 1 13 15 H10 A4 4 0 0 0 6 17",
  commit: "M3 12 H8 M16 12 H21 M16 12 A4 4 0 1 1 8 12 A4 4 0 1 1 16 12 Z",
  bug: "M8 7 A4 4 0 0 1 16 7 M6 10 H18 V14 A6 6 0 0 1 6 14 Z M3 11 H6 M18 11 H21 M4 6 L7 8 M20 6 L17 8 M4 18 L7 16 M20 18 L17 16",
  engrenagem:
    "M16 12 A4 4 0 1 1 8 12 A4 4 0 1 1 16 12 Z M12 2 V5 M12 19 V22 M2 12 H5 M19 12 H22 M5 5 L7.2 7.2 M16.8 16.8 L19 19 M19 5 L16.8 7.2 M7.2 16.8 L5 19",
  ferramenta: "M15 3 A6 6 0 0 0 9.5 12.5 L3 19 V21 H5 L11.5 14.5 A6 6 0 0 0 21 9 L17.5 12.5 L14.5 12 L14 9 Z",
  servidor: "M3 4 H21 V10 H3 Z M3 14 H21 V20 H3 Z",
  "banco-de-dados":
    "M4 6 C4 4 8 3 12 3 C16 3 20 4 20 6 V18 C20 20 16 21 12 21 C8 21 4 20 4 18 Z M4 9 C4 11 8 12 12 12 C16 12 20 11 20 9 M4 15 C4 17 8 18 12 18 C16 18 20 17 20 15",
  cpu: "M7 7 H17 V17 H7 Z M10 3 V7 M14 3 V7 M10 17 V21 M14 17 V21 M3 10 H7 M3 14 H7 M17 10 H21 M17 14 H21",
  nuvem: "M7.5 19 A4.5 4.5 0 0 1 7 10 A6 6 0 0 1 18.6 11 A4 4 0 0 1 17.5 19 Z",
  "nuvem-sobe": "M7.5 17 A4.5 4.5 0 0 1 7 8 A6 6 0 0 1 18.6 9 A4 4 0 0 1 17.5 17 M12 22 V13 M9 16 L12 13 L15 16",
  wifi: "M2.5 9 A14 14 0 0 1 21.5 9 M6 12.5 A9 9 0 0 1 18 12.5 M9.5 16 A4 4 0 0 1 14.5 16",
  bateria: "M3 8 H18 V16 H3 Z M20.5 10.5 V13.5 M5.5 10.5 H10 V13.5 H5.5 Z",

  // ── texto ─────────────────────────────────────────────────────────────────
  negrito: "M7 4 H13 A4 4 0 0 1 13 12 H7 Z M7 12 H14.5 A4 4 0 0 1 14.5 20 H7 Z",
  italico: "M10 4 H19 M5 20 H14 M14 4 L10 20",
  sublinhado: "M6 3 V11 A6 6 0 0 0 18 11 V3 M5 21 H19",
  "lista-marcada": "M3 6 H5 M9 6 H21 M3 12 H5 M9 12 H21 M3 18 H5 M9 18 H21",
  citacao: "M4 6 H10 V12 A5 5 0 0 1 5 17 M14 6 H20 V12 A5 5 0 0 1 15 17",
  link: "M10.5 13.5 A5 5 0 0 1 10.5 6.5 L13 4 A5 5 0 0 1 20 11 L18.7 12.3 M13.5 10.5 A5 5 0 0 1 13.5 17.5 L11 20 A5 5 0 0 1 4 13 L5.3 11.7",
  titulo: "M5 4 V20 M13 4 V20 M5 12 H13 M17 20 V10 L20 12",
  "alinhar-esquerda": "M4 5 H20 M4 10 H14 M4 15 H20 M4 20 H14",
} as const;

export type NomeDeIcone = keyof typeof ICONES;

/** Os que existem como massa, não como traço. */
const CHEIOS = new Set<NomeDeIcone>(["losango", "tocar", "pausar", "parar", "opcoes", "opcoes-vertical", "arrastar", "marcador"]);

/** O pingo que o traço não faz. */
const PONTOS: Partial<Record<NomeDeIcone, { cx: number; cy: number }[]>> = {
  alerta: [{ cx: 12, cy: 17.5 }],
  informacao: [{ cx: 12, cy: 7.5 }],
  pergunta: [{ cx: 12, cy: 18 }],
  instagram: [{ cx: 17.2, cy: 6.8 }],
  imagem: [{ cx: 8, cy: 8.5 }],
  etiqueta: [{ cx: 16.5, cy: 7 }],
  wifi: [{ cx: 12, cy: 19.5 }],
  servidor: [{ cx: 6.5, cy: 7 }, { cx: 6.5, cy: 17 }],
  video: [],
};

/** As famílias, na ordem em que a página do design system mostra. */
export const FAMILIAS: { nome: string; icones: NomeDeIcone[] }[] = [
  { nome: "Marca e forma", icones: ["losango", "losango-vazio", "pilha", "quadrado", "circulo", "triangulo"] },
  {
    nome: "Direção",
    icones: [
      "seta-direita", "seta-esquerda", "seta-cima", "seta-baixo", "seta-diagonal",
      "chevron-direita", "chevron-esquerda", "chevron-cima", "chevron-baixo",
      "primeira", "ultima", "desfazer", "refazer", "atualizar", "sincronizar",
      "expandir", "recolher", "tela-cheia", "mover", "arrastar",
    ],
  },
  {
    nome: "Interface",
    icones: [
      "menu", "fechar", "mais", "menos", "conferido", "opcoes", "opcoes-vertical",
      "grade", "lista", "barra-lateral", "colunas", "filtrar", "ordenar", "busca",
      "externo", "olho", "olho-fechado",
    ],
  },
  {
    nome: "Ação",
    icones: [
      "editar", "apagar", "copiar", "cortar", "anexar", "enviar", "compartilhar",
      "baixar", "subir", "imprimir", "marcador", "etiqueta", "favorito",
    ],
  },
  {
    nome: "Estado",
    icones: [
      "alerta", "informacao", "pergunta", "sucesso", "erro", "proibido", "carregando",
      "sino", "sino-mudo", "atividade", "raio", "escudo", "cadeado", "cadeado-aberto", "chave",
    ],
  },
  { nome: "Tempo e lugar", icones: ["relogio", "historico", "calendario", "ampulheta", "local", "mundo", "bussola"] },
  { nome: "Conteúdo", icones: ["nota", "pasta", "imagem", "video", "camera", "som", "mudo", "microfone", "livro", "caixa", "cartao"] },
  { nome: "Dado", icones: ["grafico-linha", "grafico-barras", "grafico-radar", "tabela", "painel"] },
  { nome: "Pessoas", icones: ["pessoa", "pessoas", "adicionar-pessoa", "balao", "baloes", "email", "telefone", "resposta", "instagram"] },
  { nome: "Mídia", icones: ["tocar", "pausar", "parar", "anterior", "proximo", "repetir", "aleatorio"] },
  {
    nome: "Construção",
    icones: [
      "codigo", "terminal", "repositorio", "commit", "bug", "engrenagem", "ferramenta",
      "servidor", "banco-de-dados", "cpu", "nuvem", "nuvem-sobe", "wifi", "bateria",
    ],
  },
  { nome: "Texto", icones: ["negrito", "italico", "sublinhado", "lista-marcada", "citacao", "link", "titulo", "alinhar-esquerda"] },
];

export function Icon({
  name,
  size = 24,
  className = "",
  title,
}: {
  name: NomeDeIcone;
  size?: number;
  className?: string;
  title?: string;
}) {
  const pontos = PONTOS[name] ?? [];
  const cheio = CHEIOS.has(name);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      <path
        d={ICONES[name]}
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinejoin="round"
        fill={cheio ? "currentColor" : "none"}
      />
      {pontos.map((p) => (
        <circle key={`${p.cx}-${p.cy}`} cx={p.cx} cy={p.cy} r={1.1} fill="currentColor" />
      ))}
    </svg>
  );
}

export const NOMES_DE_ICONE = Object.keys(ICONES) as NomeDeIcone[];
