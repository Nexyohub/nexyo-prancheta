import type { CSSProperties } from "react";
import type { DirecaoSemSite } from "@/lib/pacotes/validar-direcao-sem-site.rota";

/**
 * A direção por lead (Prancheta) nas peças do lead sem site: 4 cores e 2 fontes como variáveis (--pk-v-*, as mesmas do site
 * proposto), o layout em `data-visual` e o estilo do botão em `data-botao`; o CSS (`pacote.css`) resolve o resto só com
 * esses tokens. A direção é obrigatória: não existe peça sem ela (não há visual padrão).
 */
export function atributosDaDirecao(d: DirecaoSemSite): { "data-visual": string; "data-botao": string; style: CSSProperties } {
  const { paleta, tipografia, layout } = d.visual;
  return {
    "data-visual": layout,
    "data-botao": d.estiloBotao,
    style: {
      "--pk-v-fundo": paleta.fundo, "--pk-v-texto": paleta.texto, "--pk-v-acento": paleta.acento, "--pk-v-apoio": paleta.apoio,
      "--pk-v-fonte-titulo": `"${tipografia.titulo}", var(--nx-font)`, "--pk-v-fonte-corpo": `"${tipografia.corpo}", var(--nx-font)`,
    } as CSSProperties,
  };
}
