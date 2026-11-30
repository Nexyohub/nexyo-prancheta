import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { abrirPacotePublico } from "../_pacote/leitura";
import { DemoInterativa } from "./DemoInterativa";
import { perguntasAbertas, visualDaDemo } from "@/lib/pacotes/demo";
import { urlDaFonte } from "@/lib/pacotes/direcao";
import "../_pacote/pacote.css";

export const metadata: Metadata = {
  title: "Demonstração · Nexyo",
  description: "Demonstração preparada pela Nexyo.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function PaginaDaDemo({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const pacote = await abrirPacotePublico(token);
  if (!pacote.demo) notFound();
  const visual = visualDaDemo(pacote.demo);
  // a mesma folha de fonte do site (uma só, display=swap), que a Prancheta revisou junto
  return (
    <>
      {visual && <link rel="stylesheet" href={urlDaFonte(visual.tipografia)} precedence="default" />}
      <DemoInterativa empresa={pacote.leadNome} demo={pacote.demo} hrefDoSite={pacote.site ? `/p/${token}/site` : null} site={pacote.site} perguntadas={perguntasAbertas(pacote.demo)} />
    </>
  );
}
