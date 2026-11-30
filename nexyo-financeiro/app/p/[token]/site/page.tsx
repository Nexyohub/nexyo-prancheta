import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { abrirPacotePublico } from "../_pacote/leitura";
import { SitePropostoPagina } from "./SitePropostoPagina";
import { visualDoSite } from "@/lib/pacotes/site-proposto";
import { urlDaFonte } from "@/lib/pacotes/direcao";
import "../_pacote/pacote.css";

export const metadata: Metadata = {
  title: "Proposta de site · Nexyo",
  description: "Proposta de site preparada pela Nexyo. Não publicado.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function PaginaDoSite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const pacote = await abrirPacotePublico(token);
  if (!pacote.site) notFound();
  const visual = visualDoSite(pacote.site);
  // UMA folha de fonte, com display=swap (a mesma que a Prancheta revisou); o React a sobe para o <head>.
  return (
    <>
      {visual && <link rel="stylesheet" href={urlDaFonte(visual.tipografia)} precedence="default" />}
      <SitePropostoPagina empresa={pacote.leadNome} site={pacote.site} />
    </>
  );
}
