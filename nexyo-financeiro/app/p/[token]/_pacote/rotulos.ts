/** Sem import de servidor: o componente de cliente da demo usa estes dois. */

export function ehEndereco(fonte: string): boolean {
  return /^https?:\/\/\S+$/i.test(fonte);
}

/** Como uma fonte aparece na página: endereço sem protocolo nem barra final; texto que não é endereço fica como está. */
export function rotuloDaFonte(fonte: string): string {
  return ehEndereco(fonte) ? fonte.replace(/^https?:\/\/(www\.)?/i, "").replace(/[/?#]+$/, "") : fonte;
}

/** As redes reconhecidas pela fonte do achado: o host decide onde ele foi observado (ajustes da r4, item e). */
const REDES: [RegExp, string][] = [
  [/(^|\.)instagram\.com$/, "no Instagram"], [/(^|\.)facebook\.com$|(^|\.)fb\.com$/, "no Facebook"], [/(^|\.)tiktok\.com$/, "no TikTok"],
  [/(^|\.)linkedin\.com$/, "no LinkedIn"], [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, "no YouTube"], [/(^|\.)wa\.me$|(^|\.)whatsapp\.com$/, "no WhatsApp"],
  [/(^|\.)google\.[a-z.]+$|(^|\.)g\.page$|(^|\.)goo\.gl$/, "no Google"],
];

/**
 * Onde o achado foi observado, pela fonte da evidência: "no Instagram", "no Facebook", "no Google"..., "no site" para
 * outro endereço, e `null` sem fonte ou com fonte que não é endereço (a página não diz onde, em vez de inventar "no site").
 */
export function ondeFoiObservado(fonte: string | null | undefined): string | null {
  if (!fonte || !ehEndereco(fonte)) return null;
  let host: string;
  try { host = new URL(fonte).hostname.toLowerCase(); } catch { return null; }
  return REDES.find(([re]) => re.test(host))?.[1] ?? "no site";
}
