/**
 * A política de conteúdo do site proposto (`/p/<token>/site`). Uma fonte só para os dois lados:
 *   - o cabeçalho HTTP da rota em produção (`next.config.ts`);
 *   - o `<meta http-equiv>` do documento que a Prancheta revisa no daemon (`prancheta.daemon.tsx`), que a lente de
 *     segurança de `revisao-site.ts` exige.
 * Fonte só do Google Fonts (folha em fonts.googleapis.com, arquivo em fonts.gstatic.com); script só da própria origem
 * (o Next precisa de inline para hidratar); nada de frame, objeto, base ou formulário para fora.
 */
export const CSP_DO_SITE = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");
