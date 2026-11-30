/**
 * A regra própria do piloto automático (re-revisão 3, decisão do coordenador, 23/11). O fluxo manual segue exigindo
 * WhatsApp, e-mail, site e rede (`elegibilidadeDoFluxo`); o piloto exige só um canal para abordar (celular público, ou
 * e-mail, Instagram ou LinkedIn). Site e rede NÃO são exigidos (decisão do dono, 24/11: "o lead não precisa ter site"):
 * o pacote e a abordagem seguem com o que houver. O WhatsApp é conferido pela ponte dentro do ciclo, antes do pacote.
 */
export type FaltaDoPiloto = "celular" | "whatsapp";
export type CamposDoPiloto = {
  temCelular: boolean; whatsappConfirmado: boolean; siteUrl: string | null; instagram: string | null;
  /** Sem celular, o piloto aborda por e-mail, Instagram ou LinkedIn (decisão do dono, 23/11; lib/piloto/canais.ts). */
  temOutroCanal?: boolean;
};

export const ROTULO_DA_FALTA_DO_PILOTO: Record<FaltaDoPiloto, string> = {
  celular: "celular público, e-mail ou perfil no Instagram ou no LinkedIn", whatsapp: "WhatsApp confirmado",
};

/** `exigirWhatsapp: false` = a regra antes da conferência (o que decide se vale pedir a conferência à ponte). */
export function elegibilidadeDoPiloto(c: CamposDoPiloto, o: { exigirWhatsapp: boolean }): { elegivel: boolean; faltam: FaltaDoPiloto[] } {
  const faltam: FaltaDoPiloto[] = [];
  if (!c.temCelular && !c.temOutroCanal) faltam.push("celular");
  // o WhatsApp só é exigido de quem só tem ele (celular sem outro canal). Com e-mail, Instagram ou LinkedIn, a conferência
  // não segura o lead (dono, 24/11): o pacote abre e a abordagem segue pelo outro canal; o WhatsApp entra depois de conferido
  if (o.exigirWhatsapp && c.temCelular && !c.whatsappConfirmado && !c.temOutroCanal) faltam.push("whatsapp");
  return { elegivel: faltam.length === 0, faltam };
}

/**
 * O celular como a ponte o aceita (`hub_ponte_telefone`): só dígitos, com 55; 10 ou 11 dígitos ganham o 55; fixo de 12
 * dígitos não serve. Nulo = sem número que o WhatsApp aborde.
 */
export function celularDoPiloto(telefone: string | null | undefined): string | null {
  if (!telefone) return null;
  let d = telefone.replace(/[;/,].*$/, "").replace(/\D/g, "").replace(/^0+/, "");
  if (!d) return null;
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  else if (!((d.length === 12 || d.length === 13) && d.startsWith("55"))) return null;
  return d.length === 12 ? null : d;
}
