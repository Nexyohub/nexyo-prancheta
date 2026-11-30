"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CabecalhoDaTela } from "@/app/crm/_shell/CabecalhoDaTela";
import { IcAlertCircle, IcCheck, IcChevronRight, IcRefresh } from "@/components/icons";
import { Chip } from "@/components/ui/Chip";
import { Empty } from "@/components/ui/Empty";
import {
  CADEIA, FILTROS_VAZIOS, ROTULO_DA_SITUACAO, filtrar, ordenar,
  type ChaveDaEtapa, type FiltroSituacao, type ItemDoAndamento, type FiltrosAoVivo, type LeadNoPiloto, type ModeloAoVivo, type PassoDaCadeia, type SituacaoDaTela,
} from "@/lib/piloto/ao-vivo";
import { lerPilotoAoVivoAction } from "@/app/crm/piloto/actions";
import CartaoDoLead, { temposDasEtapas, useAgora } from "./CartaoDoLead";
import { tempoCurto, tempoFalado } from "@/lib/piloto/trilha";
import { demoAoVivo } from "./demo-ao-vivo";
import { useAoVivoDoPiloto, type Leitura } from "./useAoVivoDoPiloto";
import "./piloto-ao-vivo.css";

const LOTE = 40;
const COR_DO_TOM = { ok: "green", aviso: "orange", erro: "red", neutro: undefined } as const;
const INTEIRO = new Intl.NumberFormat("pt-BR");
const SITUACOES: { valor: FiltroSituacao; rotulo: string }[] = [
  { valor: "todas", rotulo: "Todas as situações" },
  ...(["andando", "aguardando", "parado", "falhou", "fila_do_dono", "concluido", "fora"] as SituacaoDaTela[]).map((s) => ({ valor: s, rotulo: ROTULO_DA_SITUACAO[s].rotulo })),
];

export type PropsPilotoAoVivo = {
  inicial: ModeloAoVivo;
  /** `real`: lê pela ação do servidor. `demo`: dado fictício parado. `demo-vivo`: fictício que anda sozinho, para ver a transição. */
  modo?: "real" | "demo" | "demo-vivo";
  /** Os filtros com que a tela abre (o link do Hoje leva `?etapa=` ou `?parados=1`). */
  filtrosIniciais?: FiltrosAoVivo;
};

/** O simulador do `?demo=vivo`: cada leitura avança um passo (até cinco) sobre o mesmo dado fictício. */
function simuladorDoDemo(): () => Promise<Leitura> {
  let passo = 0;
  return async () => ({ ok: true, modelo: demoAoVivo(new Date(), Math.min(5, ++passo)) });
}

function frasePassado(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 5) return "agora";
  if (s < 60) return `há ${s} s`;
  return `há ${Math.floor(s / 60)} min`;
}

export default function PilotoAoVivo({ inicial, modo = "real", filtrosIniciais }: PropsPilotoAoVivo) {
  const demo = modo !== "real";
  const [buscar] = useState<(() => Promise<Leitura>) | null>(() => (modo === "real" ? lerPilotoAoVivoAction : modo === "demo-vivo" ? simuladorDoDemo() : null));
  const { modelo, atualizadoEm, erro, lendo, mudaram, atualizarAgora } = useAoVivoDoPiloto(inicial, buscar);
  const [filtros, setFiltros] = useState<FiltrosAoVivo>(filtrosIniciais ?? FILTROS_VAZIOS);
  const [limite, setLimite] = useState(LOTE);
  const [agora, setAgora] = useState(() => Date.now());

  // o "atualizado há N s" anda sozinho, mas só com a aba à vista
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === "visible") setAgora(Date.now()); }, 5_000);
    return () => clearInterval(id);
  }, []);

  const filtrados = useMemo(() => ordenar(filtrar(modelo.leads, filtros)), [modelo.leads, filtros]);
  const visiveis = filtrados.slice(0, limite);
  const filtrando = filtros.etapa !== "todas" || filtros.situacao !== "todas" || filtros.busca !== "todas" || filtros.soParados;
  const parados = useMemo(() => modelo.leads.filter((l) => l.parado).length, [modelo.leads]);
  const mexe = (p: Partial<FiltrosAoVivo>) => { setFiltros((f) => ({ ...f, ...p })); setLimite(LOTE); };
  const t = modelo.topo;

  return (
    <div className="nx-app nx-telas crm-pagina--painel">
      <main className="nx-conteudo nx-conteudo--sem-toolbar">
        <div className="nx-aba">
          <CabecalhoDaTela
            titulo="Piloto"
            apoio="Cada lead novo, da captação até a abordagem, atualizado sozinho."
            acao={<Chip neutro ponto>{INTEIRO.format(t.total)} {t.total === 1 ? "lead" : "leads"} no piloto</Chip>}
          />
          <section className="pv" aria-label="Piloto ao vivo" data-ds>
            {demo ? <p className="pv-demo" role="note">Dados de demonstração: nenhum lead real, nada é gravado.</p> : null}

            {t.aviso ? (
              <div className="pv-aviso" role="status" data-codigo={t.aviso.codigo}>
                <IcAlertCircle size={20} aria-hidden="true" />
                <div className="pv-aviso-texto">
                  <h2 className="pv-aviso-titulo">{t.aviso.titulo}</h2>
                  <p className="pv-aviso-explica">{t.aviso.explicacao}</p>
                  <p className="pv-aviso-fazer"><strong>O que fazer:</strong> {t.aviso.oQueFazer}</p>
                </div>
              </div>
            ) : null}

            <div className="pv-topo" role="group" aria-label="Estado do piloto">
              <article className="pv-card" data-tom={t.estado === "ligado" ? "ok" : t.estado === "pausado" ? "aviso" : "neutro"}>
                <h2 className="pv-card-titulo">Piloto</h2>
                <p className="pv-card-valor"><span className="pv-ponto" aria-hidden="true" />{t.estadoRotulo}</p>
                <p className="pv-card-nota">{t.pausaFrase ?? (t.estado === "ligado" ? "Rodando sozinho, dentro do teto do dia." : "Nada sai enquanto estiver desligado.")}</p>
              </article>
              <article className="pv-card">
                <h2 className="pv-card-titulo">Envios de hoje</h2>
                <p className="pv-card-valor nx-tabular">{INTEIRO.format(t.ocupadoHoje)}<span className="pv-card-de"> de {INTEIRO.format(t.tetoHoje)}</span></p>
                <div className="pv-barra" role="progressbar" aria-label="Teto de envios de hoje ocupado (enviados mais na fila)" aria-valuemin={0} aria-valuemax={Math.max(t.tetoHoje, 1)} aria-valuenow={Math.min(t.ocupadoHoje, Math.max(t.tetoHoje, 1))}>
                  <span style={{ width: `${Math.round(t.usoDoTeto * 100)}%` }} />
                </div>
                <p className="pv-card-nota">{t.tetoFrase}</p>
                {t.emailFrase && <p className="pv-card-nota">{t.emailFrase}</p>}
              </article>
              <article className="pv-card" data-tom={t.proximaRodada.atrasada ? "erro" : undefined}>
                <h2 className="pv-card-titulo">Próxima rodada</h2>
                <p className="pv-card-valor pv-card-valor--frase">{t.proximaRodada.frase}</p>
                <p className="pv-card-nota">O ciclo analisa, escreve e agenda de 10 em 10 minutos.</p>
              </article>
              <article className="pv-card" data-tom={t.janela.aberta ? "ok" : "aviso"}>
                <h2 className="pv-card-titulo">Janela da ponte</h2>
                <p className="pv-card-valor pv-card-valor--frase">{t.janela.aberta ? "Aberta" : "Fechada"}</p>
                <p className="pv-card-nota">{t.janela.abre ? `${t.janela.abre}. ` : ""}Seg–sex, 9h às 19h.</p>
              </article>
            </div>

            <nav className="pv-funil" aria-label="Funil do dia: quantos leads estão em cada etapa agora">
              <ul>
                <li>
                  <button type="button" className="pv-etapa" aria-pressed={filtros.etapa === "todas"} onClick={() => mexe({ etapa: "todas" })}>
                    <span className="pv-etapa-n nx-tabular">{INTEIRO.format(t.total)}</span><span className="pv-etapa-rotulo">Todos</span>
                  </button>
                </li>
                {modelo.contadores.map((c) => (
                  <li key={c.chave}>
                    <button type="button" className="pv-etapa" aria-pressed={filtros.etapa === c.chave} data-vazio={c.n === 0 ? "1" : undefined}
                      onClick={() => mexe({ etapa: filtros.etapa === c.chave ? "todas" : c.chave })}>
                      <span className="pv-etapa-n nx-tabular">{INTEIRO.format(c.n)}</span><span className="pv-etapa-rotulo">{c.rotulo}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </nav>

            {modelo.foraDoFunil.fora + modelo.foraDoFunil.descartado > 0 ? (
              <p className="pv-fora" aria-label="Leads fora do funil, contados à parte">
                <span>Fora do funil:</span>
                {modelo.foraDoFunil.fora > 0 ? <button type="button" className="pv-fora-bt" aria-pressed={filtros.situacao === "fora"} onClick={() => mexe({ situacao: filtros.situacao === "fora" ? "todas" : "fora", etapa: "todas" })}>{INTEIRO.format(modelo.foraDoFunil.fora)} fora do piloto</button> : null}
                {modelo.foraDoFunil.descartado > 0 ? <button type="button" className="pv-fora-bt" aria-pressed={filtros.situacao === "descartado"} onClick={() => mexe({ situacao: filtros.situacao === "descartado" ? "todas" : "descartado", etapa: "todas" })}>{INTEIRO.format(modelo.foraDoFunil.descartado)} {modelo.foraDoFunil.descartado === 1 ? "descartado" : "descartados"}</button> : null}
              </p>
            ) : null}

            <div className="pv-filtros" role="group" aria-label="Filtros">
              <label className="pv-campo">
                <span className="nx-sr">Situação</span>
                <select className="nx-field-input" value={filtros.situacao} onChange={(e) => mexe({ situacao: e.target.value as FiltroSituacao })}>
                  {SITUACOES.map((s) => <option key={s.valor} value={s.valor}>{s.rotulo}</option>)}
                </select>
              </label>
              <label className="pv-campo pv-campo--busca">
                <span className="nx-sr">Busca (nicho e cidade)</span>
                <select className="nx-field-input" value={filtros.busca} onChange={(e) => mexe({ busca: e.target.value })} disabled={modelo.buscas.length === 0}>
                  <option value="todas">Todas as buscas</option>
                  {modelo.buscas.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </label>
              <button type="button" className="pv-alterna" aria-pressed={filtros.soParados} onClick={() => mexe({ soParados: !filtros.soParados })}>
                <IcAlertCircle size={16} aria-hidden="true" />
                Só os parados<span className="pv-alterna-n nx-tabular">{INTEIRO.format(parados)}</span>
              </button>
              {filtrando ? <button type="button" className="pv-limpar" onClick={() => mexe(FILTROS_VAZIOS)}>Limpar filtros</button> : null}
              <p className="pv-vivo" role="status" aria-live="polite" data-erro={erro ? "1" : undefined}>
                <span className="pv-vivo-ponto" data-lendo={lendo ? "1" : undefined} aria-hidden="true" />
                {erro ? <>Sem atualizar: {erro} <button type="button" className="pv-link" onClick={atualizarAgora}><IcRefresh size={14} aria-hidden="true" /> Tentar de novo</button></>
                  : <>{buscar ? "Ao vivo" : "Parado"} · atualizado {frasePassado(agora - atualizadoEm)}</>}
              </p>
            </div>

            {modelo.leads.length === 0 ? (
              <Empty titulo="Nenhum lead novo no piloto ainda" texto="Assim que a busca captar o primeiro lead, ele aparece aqui e a tela o acompanha até a abordagem." />
            ) : filtrados.length === 0 ? (
              <Empty titulo="Nenhum lead com esses filtros" texto="Troque a etapa ou a situação, ou limpe os filtros para ver todos." acao={<button type="button" className="nx-button nx-button--secondary" onClick={() => mexe(FILTROS_VAZIOS)}>Limpar filtros</button>} />
            ) : (
              <>
                <p className="pv-contagem nx-tabular" aria-live="polite">{filtrando ? `${INTEIRO.format(filtrados.length)} de ${INTEIRO.format(modelo.leads.length)}` : `${INTEIRO.format(filtrados.length)} leads`}{modelo.naFilaDoDono > 0 ? ` · ${INTEIRO.format(modelo.naFilaDoDono)} na sua fila` : ""}</p>
                <ul className="pv-lista">
                  {visiveis.map((l) => <LinhaDoLead key={l.id} lead={l} mudou={mudaram.has(l.id)} />)}
                </ul>
                {filtrados.length > visiveis.length ? (
                  <div className="pv-mais"><button type="button" className="nx-button nx-button--secondary" onClick={() => setLimite((n) => n + LOTE)}>Mostrar mais {Math.min(LOTE, filtrados.length - visiveis.length)}</button></div>
                ) : null}
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

/** O estado em poucas palavras, para o chip caber na linha. A frase inteira (item.frase) fica no card aberto. */
const ESTADO_CURTO: Record<ItemDoAndamento["estado"], string> = {
  prancheta_na_fila: "na fila da Prancheta", prancheta_trabalhando: "Prancheta montando", site_gerando: "gerando", site_pronto: "pronto",
  site_revisar_a_mao: "refazer à mão", sem_site_revisar_a_mao: "refazer as páginas", sem_site_sem_material: "sem material", site_sem_material: "pulado: sem material", sem_site_na_fila: "na fila", site_apos_resposta: "site depois da resposta", sem_site_apos_resposta: "páginas depois da resposta", mensagem_revisar_a_mao: "mensagem com a atendente", site_dispensado: "dispensado", site_falhou: "falhou",
  demo_gerando: "gerando", demo_pronta: "pronta", demo_falhou: "falhou", demo_dispensada: "dispensada",
  revisao_aprovada: "aprovada", revisao_reprovada: "reprovada",
  agendado: "agendado", na_fila: "na fila de envio", enviado_sem_aviso: "enviado, sem aviso de entrega", enviado: "enviado", entregue: "entregue",
  lido: "lido", respondeu: "respondeu", aguardando_envio_assistido: "aguardando envio assistido", envio_falhou: "falhou", envio_cancelado: "cancelado",
};
const TOM_FALADO = { ok: "", aviso: "Atenção: ", erro: "Problema: ", neutro: "" } as const;

function ChipDoAndamento({ i }: { i: ItemDoAndamento }) {
  return (
    <li className="pv-and" data-tom={i.tom} data-estado={i.estado} title={i.frase}>
      <span className="pv-and-marca" aria-hidden="true">{i.tom === "ok" ? <IcCheck size={11} /> : i.tom === "erro" ? <IcAlertCircle size={11} /> : null}</span>
      <span className="nx-sr">{TOM_FALADO[i.tom]}</span>
      <span className="pv-and-rotulo">{i.rotulo}</span>{" "}
      <span aria-hidden="true">·</span>{" "}
      <span className="pv-and-estado">{ESTADO_CURTO[i.estado]}</span>
    </li>
  );
}

function Passo({ p, tempo }: { p: PassoDaCadeia; tempo?: number }) {
  const texto = p.estado === "feito" ? "feito" : p.estado === "atual" ? "etapa atual" : p.estado === "pulado" ? "não se aplica" : "ainda não chegou";
  return (
    <li className="pv-passo" data-estado={p.estado} aria-current={p.estado === "atual" ? "step" : undefined} title={p.nota ?? undefined}>
      <span className="pv-passo-marca" aria-hidden="true">{p.estado === "feito" ? <IcCheck size={11} /> : null}</span>
      <span className="pv-passo-rotulo">{p.rotulo}</span>
      {tempo !== undefined ? <span className="pv-passo-tempo nx-tabular">{tempoCurto(tempo)}</span> : null}
      <span className="nx-sr">, {texto}{tempo !== undefined ? `, ${tempoFalado(tempo)}` : ""}{p.nota ? `. ${p.nota}` : ""}</span>
    </li>
  );
}

const ROTULO_DOS_LINKS: { chave: keyof LeadNoPiloto["links"]; rotulo: string; fora?: boolean }[] = [
  { chave: "relatorio", rotulo: "Relatório", fora: true },
  { chave: "site", rotulo: "Site novo", fora: true },
  { chave: "proposta", rotulo: "Proposta" },
  { chave: "conversa", rotulo: "Conversa" },
];

function LinhaDoLead({ lead: l, mudou }: { lead: LeadNoPiloto; mudou: boolean }) {
  const [aberto, setAberto] = useState(false);
  const posicao = CADEIA.indexOf(l.etapa as ChaveDaEtapa) + 1;
  const cor = COR_DO_TOM[l.tom];
  const links = ROTULO_DOS_LINKS.filter((x) => l.links[x.chave]);
  const agora = useAgora(aberto && l.trilha.fimEm === null);
  const tempos = aberto ? temposDasEtapas(l, agora) : null;
  return (
    <li className="pv-lead" data-aberto={aberto ? "1" : undefined} data-mudou={mudou ? "1" : undefined} data-situacao={l.situacao} data-tom={l.tom} data-parado={l.parado ? "1" : undefined}>
      <div className="pv-lead-id">
        <Link className="pv-lead-nome" href={l.links.lead}>{l.nome}</Link>
        {l.busca ? <p className="pv-lead-busca">{l.busca}</p> : null}
        {aberto ? null : <nav className="pv-links" aria-label={`Abrir peças de ${l.nome}`}>
          {links.map((x) => (
          <Link key={x.chave} href={l.links[x.chave]!} {...(x.fora ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
            {x.rotulo}<IcChevronRight size={14} aria-hidden="true" />
          </Link>
        ))}
      </nav>}
        <button type="button" className="pv-abrir" aria-expanded={aberto} aria-controls={`cl-${l.id}`} onClick={() => setAberto((v) => !v)}>
          <IcChevronRight size={14} aria-hidden="true" />{aberto ? "Fechar progresso" : "Ver progresso"}
        </button>
      </div>
      <div className="pv-meio">
        <ol className="pv-passos" aria-label={`Cadeia de ${l.nome}: etapa ${posicao} de ${CADEIA.length}, ${l.etapaRotulo}`} data-etapa={l.etapa}>
          {l.passos.map((p) => <Passo key={p.chave} p={p} tempo={tempos?.get(p.chave)} />)}
        </ol>
        <p className="pv-compacto" aria-hidden="true"><span className="nx-tabular">{posicao}/{CADEIA.length}</span> {l.etapaRotulo}</p>
        {l.andamento.length > 0 && !aberto ? (
          <ul className="pv-andamento" aria-label={`Andamento de ${l.nome}`}>
            {l.andamento.map((i) => <ChipDoAndamento key={i.chave} i={i} />)}
          </ul>
        ) : null}
      </div>
      <div className="pv-lead-estado">
        <p className="pv-lead-linha">
          <Chip cor={cor} neutro={!cor} ponto>{l.situacaoRotulo}</Chip>
          <span className="pv-lead-quando nx-tabular">{l.etapaRotulo} · {l.haQuanto}</span>
        </p>
        {l.motivo && !aberto ? <p className="pv-lead-motivo" data-curto={l.destrava ? "1" : undefined}>{l.motivo}</p> : null}
        {l.destrava && !aberto ? <p className="pv-lead-destrava"><span className="pv-lead-destrava-rotulo">O que destrava</span>{l.destrava}</p> : null}
      </div>
      {aberto ? <div className="pv-cartao" id={`cl-${l.id}`}><CartaoDoLead lead={l} agora={agora} /></div> : null}
    </li>
  );
}
