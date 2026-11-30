"use client";

import Link from "next/link";
import { MarcaDoVazio } from "@/components/ds/MarcaDoVazio";
import { Button } from "@/components/ui/Button";
import { PECAS, leituraDaPeca } from "@/components/crm/pacotes/quadro";
import { ROTULO_DA_FALTA } from "@/lib/fluxo/elegibilidade";
import type { FichaDados } from "@/lib/crm/ficha";
import { rotuloDoStatusDoPacote } from "@/lib/pacotes/refazer";

const STATUS = { gerando: "Gerando", pronto: "Pronto para revisar", falhou: "Falhou", enviado: "Enviado", aguardando_prancheta: "Site na Prancheta", revisar_humano: "Site para revisar" } as const;

/** A aba Pacote: o pacote do lead (tira de 4 peças e o status). Gerar é automático e enviar é a pessoa, no quadro; aqui só se lê. */
export function AbaPacote({ ficha, recarregar }: { ficha: FichaDados; recarregar: () => void }) {
  const s = ficha.pacote;
  if (!s.ok) {
    return <div className="fl-erro" role="alert"><p>Não deu para carregar o pacote: {s.erro}</p><Button sm onClick={recarregar}>Tentar de novo</Button></div>;
  }
  const p = s.dados;
  if (!p) {
    return (
      <div className="fl-vazio" role="status">
        <MarcaDoVazio mascote="lumi" icone="caixa" tamanho={56} />
        <b>Nenhum pacote montado</b>
        {ficha.elegibilidade && !ficha.elegibilidade.elegivel && (
          <p>{`Fora do fluxo automático. Falta: ${ficha.elegibilidade.faltam.map((f) => ROTULO_DA_FALTA[f]).join(", ")}.`}</p>
        )}
        <p>O pacote nasce sozinho quando o lead é qualificado na triagem: relatório, proposta, demonstração e site, a partir das necessidades medidas.</p>
        <Link className="fl-link" href="/crm/descobrir">Abrir a triagem</Link>
      </div>
    );
  }
  return (
    <section className="fl-secao" aria-labelledby="fl-h-pacote">
      <h3 className="fl-secao-titulo" id="fl-h-pacote">Pacote <span className="fl-mono">{p.status === "pronto" ? STATUS.pronto : rotuloDoStatusDoPacote(p)}</span></h3>
      <ul className="fl-pecas">
        {PECAS.map(({ etapa, rotulo }) => {
          const l = leituraDaPeca(p.etapas[etapa]);
          return <li className="fl-peca" key={etapa} data-tom={l.tom}><b>{rotulo}</b><span className="fl-peca-estado">{l.palavra}{l.detalhe ? ` · ${l.detalhe}` : ""}</span></li>;
        })}
      </ul>
      <Link className="fl-link" style={{ alignSelf: "flex-start" }} href="/crm/pacotes">Revisar no quadro de pacotes</Link>
    </section>
  );
}
