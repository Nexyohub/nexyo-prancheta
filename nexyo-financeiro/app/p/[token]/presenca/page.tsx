import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { urlDaFonte } from "@/lib/pacotes/direcao";
import { lerDirecaoSemSite } from "@/lib/pacotes/validar-direcao-sem-site.rota";
import { abrirPacotePublico } from "../_pacote/leitura";
import { PresencaPagina } from "./PresencaPagina";
import "../_pacote/pacote.css";

export const metadata: Metadata = {
  title: "Diagnóstico da presença · Nexyo",
  description: "Diagnóstico da presença no Instagram, preparado pela Nexyo.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function PaginaDaPresenca({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const pacote = await abrirPacotePublico(token);
  if (!pacote.semSite) notFound();
  // O design próprio do lead (Prancheta), conferido de novo na leitura. Sem direção aprovada (ou inválida): 404. Não há visual padrão.
  const direcao = lerDirecaoSemSite(pacote.semSite);
  if (!direcao) notFound();
  return (
    <>
      <link rel="stylesheet" href={urlDaFonte(direcao.visual.tipografia)} precedence="default" />
      <PresencaPagina presenca={pacote.semSite.presenca} direcao={direcao} />
    </>
  );
}
