"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "@/components/ds/icons";
import { RESPOSTA_DE_TRANSBORDO, visualDaDemo, type Demo, type DemoAgente, type DemoPlataforma, type DemoSistema, type DemoSiteFalha } from "@/lib/pacotes/demo";
import { ehEndereco, ondeFoiObservado, rotuloDaFonte } from "../_pacote/rotulos";
import { varsDoVisual } from "@/lib/pacotes/direcao";
import type { SiteProposto } from "@/lib/pacotes/site-proposto";

/**
 * A demonstração pública do pacote (`/p/<token>/demo`): quem abre é a empresa prospectada, quase sempre no celular.
 *
 * Regra que o arquivo inteiro sustenta: a página mostra a demo regenerada do cadastro e nada além. Os chips são perguntas
 * de modelo fechado do nicho (nunca as lidas nos comentários, que eram texto de terceiros), resposta sem fato do cadastro
 * é o transbordo, e o que é ilustrativo leva o selo "Ilustrativo".
 * `perguntadas` existe para a prova visual e para o teste renderizarem a conversa já andada, sem JavaScript.
 */

const DIGITANDO_MS = 700;

/** `site`: o site proposto do mesmo pacote; o "depois" do antes e depois mostra o conteúdo dele (não o achado de novo). */
type Props = { empresa: string; demo: Demo; hrefDoSite: string | null; perguntadas?: number[]; site?: SiteProposto | null };

export function DemoInterativa({ empresa, demo, hrefDoSite, perguntadas = [], site = null }: Props) {
  const { necessidade } = demo;
  // A direção visual do lead (Prancheta), a mesma do site: cores e fontes como variáveis, layout em `data-visual`.
  const visual = visualDaDemo(demo);
  return (
    <div className="pk pk-demo" data-demo={demo.tipo} data-acento={demo.estilo?.acento ?? "neutro"} data-densidade={demo.estilo?.densidade ?? "padrao"} data-entrada={demo.estilo?.entrada ?? "heroi"}
      data-visual={visual?.layout} style={visual ? (varsDoVisual(visual) as CSSProperties) : undefined}>
      <header className="pk-topo">
        <p className="pk-topo-pilula vidro-forte">
          <span>Demonstração para <strong>{empresa}</strong></span>
          <span className="pk-topo-autor">· feita pela Nexyo</span>
        </p>
      </header>

      <main className="pk-demo-corpo">
        <section className="pk-demo-contexto" aria-labelledby="pk-demo-titulo">
          {/* o h1 é o que a demo MOSTRA (título fixo do tipo); o achado, quase sempre uma falha, fica como contexto abaixo */}
          <h1 id="pk-demo-titulo">{tituloDaDemo(demo)}</h1>
          <p className="pk-demo-achado"><span className="pk-demo-achado-rotulo">O que observamos</span> {necessidade.titulo}</p>
          {/* no antes e depois, a evidência e a fonte ficam no lado "antes" do palco: o contexto não as repete */}
          {demo.tipo !== "site_antes_depois" && necessidade.evidencia && <p className="pk-demo-evidencia">{necessidade.evidencia}</p>}
          {demo.tipo !== "site_antes_depois" && necessidade.fonte && <p className="pk-demo-origem">Observado em <Fonte fonte={necessidade.fonte} /></p>}
          <p className="pk-demo-como">{demo.tipo === "site_antes_depois" ? comoUsarAntesDepois(demo.antes.fonte) : COMO_USAR[demo.tipo]}</p>
        </section>

        <section className="pk-demo-palco" aria-label="Demonstração">
          {demo.tipo === "agente_whatsapp" && <Conversa empresa={empresa} demo={demo} perguntadas={perguntadas} hrefDoSite={hrefDoSite} />}
          {demo.tipo === "plataforma" && <Plataforma empresa={empresa} demo={demo} />}
          {demo.tipo === "sistema_orcamento" && <Sistema demo={demo} />}
          {demo.tipo === "site_antes_depois" && <AntesDepois empresa={empresa} demo={demo} hrefDoSite={hrefDoSite} site={site} />}
        </section>
      </main>

      <footer className="pk-demo-rodape">
        <p className="pk-demo-nota">
          Demonstração feita pela Nexyo só com informação pública de {empresa}. Nenhuma mensagem daqui é enviada a alguém.
          {hrefDoSite && demo.tipo !== "site_antes_depois" && <> <a href={hrefDoSite}>Ver o site proposto</a></>}
        </p>
      </footer>
    </div>
  );
}

/**
 * O título da demo: o que ela mostra, escrito aqui (não pela IA) e igual para todo lead do tipo. Achado negativo nunca
 * vira título de venda (25/11, pacote 2b719e33: "Não encontramos formulário de contato na página" era o h1).
 */
export function tituloDaDemo(demo: Demo): string {
  switch (demo.tipo) {
    case "agente_whatsapp": return "Como seria o atendimento automático no WhatsApp";
    case "plataforma": return demo.modelo === "checkout" ? "Como seria comprar sem esperar resposta" : "Como seria agendar sem esperar resposta";
    case "sistema_orcamento": return "Como seria pedir orçamento e acompanhar o andamento";
    case "site_antes_depois": return "Como ficaria a página";
    default: return "Como funcionaria na prática";
  }
}

const COMO_USAR: Record<Exclude<Demo["tipo"], "site_antes_depois">, string> = {
  agente_whatsapp: "Esta é uma conversa simulada de WhatsApp, com perguntas comuns no ramo. Toque em uma e veja a resposta do agente: ele só usa o que está no cadastro da empresa, e o que não sabe passa para a equipe.",
  plataforma: "Este é o caminho que o cliente faria sozinho, sem esperar resposta por mensagem. É um fluxo ilustrativo: avance pelos passos.",
  sistema_orcamento: "Este é um pedido de orçamento com andamento visível para o cliente. É um fluxo ilustrativo: envie o pedido de exemplo e avance.",
};

/** O antes e depois diz ONDE o achado foi observado pela fonte da evidência (no Instagram, no site...), nunca "no site" fixo. */
function comoUsarAntesDepois(fonte: string | null): string {
  const onde = ondeFoiObservado(fonte);
  return `Primeiro, o que foi observado ${onde ? `${onde} ` : ""}hoje; depois, a página proposta, com o conteúdo que ela já tem.`;
}

function Fonte({ fonte }: { fonte: string }) {
  if (!ehEndereco(fonte)) return <>{fonte}</>;
  return <a href={fonte} target="_blank" rel="noreferrer noopener nofollow">{rotuloDaFonte(fonte)}</a>;
}

/* ─── Agente de WhatsApp ─────────────────────────────────────────────────── */

type Fala = { de: "visitante"; texto: string } | { de: "agente"; texto: string; fonte: string | null; transbordo: boolean };

function respostaDe(demo: DemoAgente, pergunta: string): Fala {
  const r = demo.respostas.find((x) => x.pergunta === pergunta);
  // Pergunta sem resposta gravada segue a régua do gerador: o agente não improvisa, passa para uma pessoa.
  return r
    ? { de: "agente", texto: r.resposta, fonte: r.fonte, transbordo: r.transbordo }
    : { de: "agente", texto: RESPOSTA_DE_TRANSBORDO, fonte: null, transbordo: true };
}

function fioDe(demo: DemoAgente, indices: number[]): Fala[] {
  return indices.flatMap((i) => {
    const p = demo.perguntas[i];
    return p ? [{ de: "visitante", texto: p.pergunta } as Fala, respostaDe(demo, p.pergunta)] : [];
  });
}

function Conversa({ empresa, demo, perguntadas, hrefDoSite }: { empresa: string; demo: DemoAgente; perguntadas: number[]; hrefDoSite: string | null }) {
  const [feitas, setFeitas] = useState<number[]>(perguntadas);
  const [fio, setFio] = useState<Fala[]>(() => fioDe(demo, perguntadas));
  const [digitando, setDigitando] = useState(false);
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rolo = useRef<HTMLDivElement>(null);

  useEffect(() => () => { if (espera.current) clearTimeout(espera.current); }, []);
  useEffect(() => {
    const el = rolo.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [fio, digitando]);

  if (demo.perguntas.length === 0) {
    return (
      <div className="pk-painel vidro-estatico pk-sem-perguntas">
        <Icon name="balao" size={24} />
        <p>Não há perguntas de exemplo para o ramo de {empresa}. A conversa fica vazia de propósito.</p>
        {hrefDoSite && <a className="pk-botao" href={hrefDoSite}>Ver o site proposto <Icon name="seta-direita" size={16} /></a>}
      </div>
    );
  }

  function perguntar(i: number) {
    if (digitando || feitas.includes(i)) return;
    const pergunta = demo.perguntas[i].pergunta;
    const resposta = respostaDe(demo, pergunta);
    setFeitas((f) => [...f, i]);
    const semMovimento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (semMovimento) {
      setFio((f) => [...f, { de: "visitante", texto: pergunta }, resposta]);
      return;
    }
    setFio((f) => [...f, { de: "visitante", texto: pergunta }]);
    setDigitando(true);
    espera.current = setTimeout(() => {
      setFio((f) => [...f, resposta]);
      setDigitando(false);
    }, DIGITANDO_MS);
  }

  function recomecar() {
    if (espera.current) clearTimeout(espera.current);
    setDigitando(false);
    setFeitas([]);
    setFio([]);
  }

  const acabou = feitas.length === demo.perguntas.length && !digitando;

  return (
    <div className="pk-painel vidro-estatico pk-chat">
      <div className="pk-chat-cab">
        <span className="pk-chat-avatar" aria-hidden="true">{empresa.trim().charAt(0).toUpperCase()}</span>
        <p>
          <strong>{empresa}</strong>
          <span>Agente de atendimento · conversa simulada</span>
        </p>
      </div>

      <div className="pk-chat-fio" ref={rolo} role="log" aria-live="polite" aria-label="Conversa simulada" tabIndex={0}>
        <p className="pk-chat-aviso">Conversa simulada. Toque em uma pergunta comum no ramo.</p>
        {fio.map((fala, i) => (
          <div key={i} className={`pk-fala pk-fala--${fala.de}`}>
            <p className="pk-balao">{fala.texto}</p>
            {fala.de === "agente" && fala.transbordo && (
              <p className="pk-fala-nota"><Icon name="pessoa" size={16} /> Sem informação pública para responder: a conversa passa para uma pessoa.</p>
            )}
            {fala.de === "agente" && !fala.transbordo && fala.fonte && (
              <p className="pk-fala-nota">Resposta tirada de {rotuloDaFonte(fala.fonte)}</p>
            )}
          </div>
        ))}
        {digitando && (
          <div className="pk-fala pk-fala--agente">
            <p className="pk-balao pk-digitando"><span className="pk-so-leitor">O agente está digitando</span><i /><i /><i /></p>
          </div>
        )}
      </div>

      <div className="pk-chat-perguntas">
        <p id="pk-perguntas-rotulo">Perguntas comuns no ramo</p>
        <ul role="list" aria-labelledby="pk-perguntas-rotulo">
          {demo.perguntas.map((p, i) => (
            <li key={p.pergunta}>
              <button type="button" className="pk-chip" data-pergunta data-feita={feitas.includes(i) || undefined} disabled={digitando || feitas.includes(i)} onClick={() => perguntar(i)}>{p.pergunta}</button>
            </li>
          ))}
        </ul>
        {acabou && <button type="button" className="pk-botao pk-botao--quieto" onClick={recomecar}><Icon name="atualizar" size={16} /> Recomeçar a conversa</button>}
      </div>
    </div>
  );
}

/* ─── Fluxos ilustrativos (plataforma e sistema) ─────────────────────────── */

function Trilho({ passos, atual }: { passos: string[]; atual: number }) {
  return (
    <ol className="pk-trilho">
      {passos.map((p, i) => (
        <li key={p} data-estado={i < atual ? "feito" : i === atual ? "atual" : "depois"} aria-current={i === atual ? "step" : undefined}>
          <span className="pk-trilho-marca" aria-hidden="true">{i < atual ? <Icon name="conferido" size={16} /> : i + 1}</span>
          <span>{p}</span>
        </li>
      ))}
    </ol>
  );
}

function Moldura({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="pk-painel vidro-estatico pk-fluxo">
      <div className="pk-fluxo-cab">
        <strong>{titulo}</strong>
        <span className="pk-selo">Ilustrativo</span>
      </div>
      {children}
    </div>
  );
}

function Plataforma({ empresa, demo }: { empresa: string; demo: DemoPlataforma }) {
  const [atual, setAtual] = useState(0);
  const [escolha, setEscolha] = useState<string | null>(null);
  const ultimo = demo.passos.length - 1;
  const fim = atual > ultimo;
  return (
    <Moldura titulo={demo.modelo === "checkout" ? "Compra pelo site" : "Agendamento pelo site"}>
      <Trilho passos={demo.passos} atual={atual} />
      <div className="pk-fluxo-cena" aria-live="polite">
        {atual === 0 && (demo.servicos.length > 0 ? (
          <ul role="list" className="pk-opcoes">
            {demo.servicos.map((s) => (
              <li key={s}><button type="button" className="pk-chip" aria-pressed={escolha === s} onClick={() => setEscolha(s)}>{s}</button></li>
            ))}
          </ul>
        ) : (
          <p>A lista entra aqui quando {empresa} definir o que oferece pelo site.</p>
        ))}
        {atual > 0 && !fim && <p>Passo {atual + 1} de {demo.passos.length}: {demo.passos[atual].toLowerCase()}{escolha ? `, para “${escolha}”` : ""}.</p>}
        {fim && <p>Fluxo concluído, sem troca de mensagem. Nada foi gravado: é uma demonstração.</p>}
      </div>
      <div className="pk-fluxo-acoes">
        <button type="button" className="pk-botao pk-botao--quieto" disabled={atual === 0} onClick={() => setAtual((a) => Math.max(0, a - 1))}>Voltar</button>
        {fim
          ? <button type="button" className="pk-botao" onClick={() => { setAtual(0); setEscolha(null); }}>Recomeçar</button>
          : <button type="button" className="pk-botao" onClick={() => setAtual((a) => a + 1)}>{atual === ultimo ? "Concluir" : "Continuar"}</button>}
      </div>
    </Moldura>
  );
}

function Sistema({ demo }: { demo: DemoSistema }) {
  const [atual, setAtual] = useState(-1);
  const ultimo = demo.andamento.length - 1;
  return (
    <Moldura titulo="Pedido de orçamento">
      <dl className="pk-campos" data-enviado={atual >= 0 || undefined}>
        {demo.campos.map((c) => (
          <div key={c}><dt>{c}</dt><dd aria-hidden="true" /></div>
        ))}
      </dl>
      <Trilho passos={demo.andamento} atual={atual} />
      <div className="pk-fluxo-cena" aria-live="polite">
        {atual < 0 && <p>O cliente preenche os campos acima e acompanha o andamento, sem precisar perguntar de novo.</p>}
        {atual >= 0 && <p>O cliente vê agora: {demo.andamento[atual].toLowerCase()}.</p>}
      </div>
      <div className="pk-fluxo-acoes">
        {atual < 0 && <button type="button" className="pk-botao" onClick={() => setAtual(0)}>Enviar pedido de exemplo</button>}
        {atual >= 0 && atual < ultimo && <button type="button" className="pk-botao" onClick={() => setAtual((a) => a + 1)}>Avançar o andamento</button>}
        {atual >= ultimo && <button type="button" className="pk-botao" onClick={() => setAtual(-1)}>Recomeçar</button>}
      </div>
    </Moldura>
  );
}

/* ─── Site: antes e depois ───────────────────────────────────────────────── */

/** O conteúdo do site proposto que o "depois" mostra: a chamada do herói, o CTA e os serviços (tudo já conferido pelas travas). */
function previaDoSite(site: SiteProposto | null) {
  if (!site) return null;
  const hero = site.secoes.find((s) => s.tipo === "hero");
  const chamada = hero?.tipo === "hero" ? hero.chamada ?? hero.subtitulo ?? (hero.titulo || null) : null;
  const servicos = site.secoes.flatMap((s) => (s.tipo === "servicos" ? s.itens : [])).slice(0, 4);
  return { chamada, local: hero?.tipo === "hero" ? hero.local : null, cta: site.cta.rotulo, servicos };
}

/**
 * Antes e depois FIXOS, lado a lado no computador e um sobre o outro no celular (dono, 25/11: a alternância abria só
 * com o achado que o contexto já mostrava, e metade da tela ficava vazia). O depois é a página proposta de verdade.
 */
function AntesDepois({ empresa, demo, hrefDoSite, site }: { empresa: string; demo: DemoSiteFalha; hrefDoSite: string | null; site: SiteProposto | null }) {
  const previa = previaDoSite(site);
  // o que a prévia já mostra (a chamada e os serviços) não se repete na lista do depois
  const naPrevia = new Set([previa?.chamada, ...(previa?.servicos ?? [])].map(chaveDaFrase));
  const itensDoDepois = demo.depois.itens.filter((i) => !naPrevia.has(chaveDaFrase(i)));
  // Sem a página proposta e sem achado que ela resolva, não há "depois" para mostrar (nada de item genérico).
  const temDepois = previa !== null || demo.depois.itens.length > 0;
  return (
    <div className="pk-antes-depois">
      <div className="pk-painel vidro-estatico pk-lado" data-lado="antes">
        <h2 className="pk-lado-rotulo">Antes</h2>
        <p className="pk-lado-falha">{demo.antes.evidencia ?? demo.antes.titulo}</p>
        {demo.antes.fonte && <p className="pk-fala-nota">Observado em <Fonte fonte={demo.antes.fonte} /></p>}
      </div>
      {temDepois && (
        <div className="pk-painel vidro-estatico pk-lado" data-lado="depois">
          <h2 className="pk-lado-rotulo">Depois <span className="pk-selo">Ilustrativo</span></h2>
          {previa && (
            <div className="pk-previa" aria-label="Página proposta">
              <p className="pk-previa-marca">{empresa}</p>
              {previa.chamada && <p className="pk-previa-chamada">{previa.chamada}</p>}
              {previa.local && <p className="pk-previa-local"><Icon name="local" size={16} /> {previa.local}</p>}
              {previa.servicos.length > 0 && <ul role="list" className="pk-previa-servicos">{previa.servicos.map((x) => <li key={x}>{x}</li>)}</ul>}
              <span className="pk-previa-cta">{previa.cta}</span>
            </div>
          )}
          {itensDoDepois.length > 0 && (
            <ul className="pk-lista-feita">
              {itensDoDepois.map((item) => <li key={item}><Icon name="conferido" size={16} /> {item}</li>)}
            </ul>
          )}
          {hrefDoSite && <a className="pk-botao" href={hrefDoSite}>Ver o site proposto <Icon name="seta-direita" size={16} /></a>}
        </div>
      )}
    </div>
  );
}

/** A forma de comparar duas frases: sem diferença de maiúscula, espaço ou pontuação final. */
function chaveDaFrase(t: string | null | undefined): string {
  return (t ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ").replace(/[\s.!?;:,]+$/u, "").trim();
}
