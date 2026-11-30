import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { urlDaFonte } from "@/lib/pacotes/direcao";
import { lerDirecaoSemSite } from "@/lib/pacotes/validar-direcao-sem-site.rota";
import { abrirPacotePublico } from "../_pacote/leitura";
import { LinksPagina } from "./LinksPagina";
import "../_pacote/pacote.css";

export const metadata: Metadata = {
  title: "Página de links proposta · Nexyo",
  description: "Prévia de página de links, preparada pela Nexyo. Não publicado.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function PaginaDeLinks({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const pacote = await abrirPacotePublico(token);
  if (!pacote.semSite) notFound();
  // O design próprio do lead (Prancheta), conferido de novo na leitura. Sem direção aprovada (ou inválida): 404. Não há visual padrão.
  const direcao = lerDirecaoSemSite(pacote.semSite);
  if (!direcao) notFound();
  return (
    <>
      <link rel="stylesheet" href={urlDaFonte(direcao.visual.tipografia)} precedence="default" />
      <LinksPagina pagina={pacote.semSite.links} direcao={direcao} />
    </>
  );
}
