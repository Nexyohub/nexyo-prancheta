import { Icon } from "@/components/ds/icons";
import { ETAPAS, type Etapa } from "@/lib/pacotes/tipos";
import { rotuloDoStatusDoPacote } from "@/lib/pacotes/refazer";
import type { PacoteNoQuadro } from "@/lib/quadro-pacotes/leitura";
import { PECAS, ROTULO_DA_GRAVIDADE, dataCurta, ehPecaPublica, esperasDoPacote, falhasDoPacote, haQuanto, leituraDaPeca, linkDaPeca, linhaDoLead, type Parada, type TomDaPeca } from "./quadro";

const SELO_DO_STATUS = { pronto: ["au-badge--success", "Pronto"], gerando: ["au-badge--info", "Gerando"], falhou: ["au-badge--danger", "Falhou"], enviado: ["", "Enviado"], aguardando_prancheta: ["au-badge--info", ""], revisar_humano: ["au-badge--danger", ""] } as const;
const SELO_DA_PECA: Record<TomDaPeca, string> = { pronto: "au-badge--success", andando: "au-badge--info", falha: "au-badge--danger", fila: "", espera: "" };

type Props = {
  pacote: PacoteNoQuadro;
  focado?: boolean;
  /** Gestor ou acima gera de novo; o servidor confere de novo. */
  podeRefazer: boolean;
  /** Peça sendo refeita agora (`<id>:<etapa>`): o botão diz o gerúndio e não aceita segundo clique. */
  refazendo?: string | null;
  acabaram?: ReadonlySet<string>;
  /** O pacote parou sem ninguém gerando (`paradaDoPacote`): o cartão diz e oferece gerar de novo a quem pode. */
  parada?: Parada | null;
  usuarioId?: string;
  agora?: number;
  aoFocar?: (id: string) => void;
  aoRevisar?: (id: string) => void;
  aoRefazer?: (id: string, etapa: Etapa) => void;
};

/**
 * O cartão de um pacote, como na prancha v27: selo do estado e há quanto tempo, empresa, o que foi observado de mais grave, as quatro
 * peças em selos (palavra e ponto, nunca só cor), o progresso e o que fazer. Em Pronto, "Revisar e enviar"; com falha ou geração parada,
 * "Gerar de novo", só para gestor ou acima. Não há ação de gerar: o pacote nasce sozinho. Pacote de lead com a triagem desfeita continua à
 * vista, marcado, e sem "Revisar e enviar".
 */
export function CartaoPacote({ pacote: p, focado = false, podeRefazer, refazendo = null, acabaram, parada = null, usuarioId, agora = 0, aoFocar, aoRevisar, aoRefazer }: Props) {
  const falhas = falhasDoPacote(p);
  const esperas = esperasDoPacote(p);
  const desfeita = p.triagemDesfeita && p.status !== "enviado";
  const retomando = parada ? refazendo === `${p.id}:${parada.etapa}` : false;
  const prontas = ETAPAS.filter((e) => p.etapas[e]?.status === "pronto").length;
  const [classeSelo] = SELO_DO_STATUS[p.status];
  const rotuloSelo = rotuloDoStatusDoPacote(p);
  const quando = p.status === "enviado"
    ? `enviado em ${dataCurta(p.enviado_em) ?? "data não registrada"}`
    : agora > 0 ? `${p.status === "falhou" ? "parou" : p.status === "gerando" ? "gerando" : "pronto"} há ${haQuanto(p.atualizado_em, agora)}` : "";
  return (
    <li>
      <article
        id={`pct-${p.id}`} className="pj-card" data-status={p.status} data-foco={focado ? "" : undefined}
        aria-current={focado ? "true" : undefined} aria-labelledby={`pct-nome-${p.id}`} onClick={aoFocar ? () => aoFocar(p.id) : undefined}
      >
        <div className="pj-card__top">
          <span className={`au-badge ${classeSelo}`.trim()}>{p.status !== "enviado" && <span className="au-badge__dot" />}{rotuloSelo}</span>
          {quando && <span className="pj-mono">{quando}</span>}
        </div>
        <h2 className="pj-card__name" id={`pct-nome-${p.id}`}>{p.lead.nome}</h2>
        <p className="pj-card__client">{linhaDoLead(p.lead)}</p>
        <p className="pt-muted">
          {p.principal ? `Gravidade ${ROTULO_DA_GRAVIDADE[p.principal.gravidade].toLowerCase()}: ${p.principal.titulo.charAt(0).toLowerCase()}${p.principal.titulo.slice(1)}.` : "Necessidade não observada."}
        </p>

        <ul className="pj-card__pecas" aria-label="Peças do pacote">
          {PECAS.map(({ etapa, rotulo }) => {
            const leitura = leituraDaPeca(p.etapas[etapa]);
            const href = linkDaPeca(p, etapa);
            const fora = ehPecaPublica(etapa);
            const selo = (
              <span className={`au-badge ${SELO_DA_PECA[leitura.tom]}`.trim()} data-acabou={acabaram?.has(`${p.id}:${etapa}`) ? "" : undefined}>
                {SELO_DA_PECA[leitura.tom] && <span className="au-badge__dot" />}{rotulo}
              </span>
            );
            const nome = `${rotulo} de ${p.lead.nome}: ${leitura.palavra}.`;
            return (
              <li key={etapa} title={rotulo}>
                {href
                  ? <a href={href} onClick={(e) => e.stopPropagation()} {...(fora ? { target: "_blank", rel: "noopener noreferrer" } : {})} aria-label={`${nome} ${fora ? "Abre em nova aba." : "Abre o rascunho no dash."}`}>{selo}</a>
                  : <span aria-label={nome}>{selo}</span>}
              </li>
            );
          })}
        </ul>

        {esperas.map((e) => <p key={e.motivo} className="pt-muted pj-nota"><Icon name="relogio" size={14} />{`${e.rotulos}: ${e.motivo}`}</p>)}

        {falhas.map((f) => {
          const ocupada = refazendo === `${p.id}:${f.etapa}`;
          return (
            <div key={f.etapa} className="pj-falha" role="group" aria-label={`Falha em ${f.rotulo}`}>
              <p className="pj-danger"><strong>{`${f.rotulo} falhou.`}</strong>{` ${f.erro} `}<span className="pj-mono">{f.tentativa}</span></p>
              {podeRefazer && aoRefazer && (
                <button type="button" className="au-btn au-btn--secondary au-btn--sm" aria-busy={ocupada || undefined} disabled={ocupada} onClick={(e) => { e.stopPropagation(); aoRefazer(p.id, f.etapa); }}>
                  {ocupada ? "Gerando de novo" : "Gerar de novo"}
                </button>
              )}
            </div>
          );
        })}

        {parada && (
          <div className="pj-falha" role="group" aria-label="Geração parada">
            <p className="pj-danger"><strong>A geração parou.</strong>{` ${parada.frase}`}</p>
            {podeRefazer && aoRefazer && (
              <button type="button" className="au-btn au-btn--secondary au-btn--sm" aria-busy={retomando || undefined} disabled={retomando} onClick={(e) => { e.stopPropagation(); aoRefazer(p.id, parada.etapa); }}>
                {retomando ? "Gerando de novo" : "Gerar de novo"}
              </button>
            )}
          </div>
        )}

        {p.status === "revisar_humano" && (p.etapas as unknown as Record<string, { status?: string } | undefined>).mensagem?.status === "falhou" && (
          <div className="pj-falha" role="group" aria-label="Mensagem para refazer">
            <p className="pj-danger"><strong>A mensagem da Helena não foi aprovada.</strong>{" Refazer devolve o pacote para ela escrever de novo na próxima rodada."}</p>
            {/* a etapa passada não decide o caminho: o refazer do quadro lê o pacote e reabre a mensagem pela atendente */}
            {podeRefazer && aoRefazer && (
              <button type="button" className="au-btn au-btn--secondary au-btn--sm" aria-busy={refazendo === `${p.id}:site` || undefined} disabled={refazendo === `${p.id}:site`} onClick={(e) => { e.stopPropagation(); aoRefazer(p.id, "site"); }}>
                {refazendo === `${p.id}:site` ? "Devolvendo à atendente" : "Refazer pela atendente"}
              </button>
            )}
          </div>
        )}

        {desfeita && <p className="pt-muted pj-nota"><Icon name="alerta" size={14} />Triagem desfeita: o lead não está mais qualificado, e este pacote não vai para envio.</p>}

        <div className="pj-prog">
          <div className="au-progress" role="progressbar" aria-label="Peças prontas" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((prontas / ETAPAS.length) * 100)}>
            <div className="au-progress__bar" style={{ transform: `scaleX(${prontas / ETAPAS.length})` }} />
          </div>
          <span>{prontas}/{ETAPAS.length}</span>
        </div>

        <div className="pj-card__foot">
          <span className="pj-mono">{p.status === "enviado" ? (usuarioId && p.enviado_por === usuarioId ? "Enviado por você" : "Enviado") : `${prontas} de ${ETAPAS.length} peças`}</span>
          {p.status === "pronto" && !desfeita && aoRevisar && (
            <button type="button" className="au-btn au-btn--secondary au-btn--sm" onClick={(e) => { e.stopPropagation(); aoRevisar(p.id); }}>Revisar e enviar</button>
          )}
        </div>
      </article>
    </li>
  );
}
