import { Icon } from "@/components/ds/icons";
import { ESTILO_PADRAO, varsDoVisual as variaveisDoVisual } from "@/lib/pacotes/direcao";
import type { CSSProperties } from "react";
import { tomDoNicho, visualDoSite, type AntesDepoisDoSite, type Secao, type SiteProposto } from "@/lib/pacotes/site-proposto";
import { ehEndereco, rotuloDaFonte } from "../_pacote/rotulos";

/**
 * O site proposto do pacote (`/p/<token>/site`), renderizado na ordem gravada em `secoes`: a que a IA escreveu na
 * Prancheta a partir do material do lead (Etapa 2), conferida pelas travas antes de gravar.
 *
 * Duas vozes na mesma página, e elas não se misturam: a faixa escura do topo e a nota do fim são da Nexyo (dizem que é
 * proposta e que não está publicada); o miolo claro é o site da empresa, só com o que foi observado em fonte pública.
 * Seção sem dado não existe, e o botão "Fale conosco" leva à seção de contato da própria página: a proposta não
 * publica telefone, e-mail nem link de mensagem de terceiro.
 */

/**
 * O tom e o estilo vêm do site (direção da Prancheta ou régua do código); site gravado antes disso cai no tom do nicho
 * e no `ESTILO_PADRAO`. O estilo vira `data-*` na raiz e o `pacote.css` resolve cada um só com tokens do DS.
 * Ritmo alternado: as seções do miolo alternam claro/escuro a partir da segunda (`data-faixa`).
 */

/**
 * Só as seções do cadastro em modelo fechado existem no tipo (herói, "sobre" e "onde estamos"): serviços, depoimentos e
 * seções do site atual eram texto livre e saíram do tipo e daqui (achado do Sonnet, 24/11). Desde a Etapa 2 o texto é
 * escrito pela IA e conferido pelas travas contra o material antes de gravar; a página renderiza o JSON gravado.
 */
const ANCORA: Record<Secao["tipo"], string> = { hero: "inicio", sobre: "sobre", cidade: "onde", servicos: "servicos", destaques: "destaques", depoimentos: "depoimentos" };
const ancora = (s: Secao) => ANCORA[s.tipo];

export function SitePropostoPagina({ empresa, site }: { empresa: string; site: SiteProposto }) {
  // O topo e o rodapé levam o NOME da empresa (do cadastro), nunca o título do herói (que pode ser o slogan do material).
  const nome = empresa;
  const servicos = site.secoes.flatMap((s) => (s.tipo === "servicos" ? s.itens : []));
  const menu = site.secoes.filter((s) => s.tipo !== "hero");
  // A direção visual do lead (Prancheta): cores e fontes como variáveis, o layout como `data-visual` e o ritmo que a IA
  // escolheu (TUDO IA, 25/11); o CSS resolve o resto. Com visual, nada do nicho entra (tom, acento, herói, prova).
  // Sem visual é site gravado antes da Etapa 2: o tom do nicho e o ESTILO_PADRAO de antes, só para ele renderizar igual.
  const visual = visualDoSite(site);
  const estilo = site.estilo ?? ESTILO_PADRAO;
  const ritmo = visual ? visual.ritmo ?? ESTILO_PADRAO.ritmo : estilo.ritmo;
  const faixa = (i: number) => (ritmo === "alternado" && i % 2 === 1 ? "escura" : "clara");
  const varsDoVisual = visual ? (variaveisDoVisual(visual) as CSSProperties) : undefined;
  const atributos = visual
    ? { "data-visual": visual.layout, "data-ritmo": ritmo, "data-densidade": visual.densidade ?? ESTILO_PADRAO.densidade, "data-entrada": visual.entrada ?? ESTILO_PADRAO.entrada }
    : {
        "data-tom": site.tom ?? tomDoNicho(site.nicho), "data-ritmo": estilo.ritmo, "data-acento": estilo.acento, "data-heroi": estilo.heroi,
        "data-densidade": estilo.densidade, "data-entrada": estilo.entrada, "data-prova": estilo.prova,
      };
  return (
    <div className="pk pk-site" style={varsDoVisual} {...atributos}>
      <p className="pk-faixa" role="note">
        Proposta de site feita pela Nexyo para <strong>{empresa}</strong><span> · não publicado</span>
      </p>

      <header className="pk-site-cab">
        <a className="pk-site-marca" href="#inicio">{nome}</a>
        {menu.length > 0 && (
          <nav aria-label="Seções">
            <ul role="list">
              {menu.map((s) => <li key={ancora(s)}><a href={`#${ancora(s)}`}>{s.titulo}</a></li>)}
            </ul>
          </nav>
        )}
        <a className="pk-site-cta pk-site-cta--cab" href="#contato">{site.cta.rotulo}</a>
      </header>

      <main>
        {site.secoes.filter((s) => s.tipo === "hero").map((s) => <SecaoDoSite key="hero" secao={s} cta={site.cta.rotulo} empresa={empresa} servicos={servicos} daIa={!!visual} />)}
        {menu.map((s, i) => <SecaoDoSite key={ancora(s)} secao={s} cta={site.cta.rotulo} faixa={faixa(i)} />)}
        {site.antesDepois && <AntesDepois dados={site.antesDepois} faixa={faixa(menu.length)} />}

        <section id="contato" className="pk-site-contato" data-secao="contato" aria-labelledby="pk-contato-titulo">
          <h2 id="pk-contato-titulo">{site.cta.rotulo}</h2>
          {/* TUDO IA: a nota é escrita pela IA e conferida (sem contato nem preço); site antigo segue com a de antes */}
          <p className="pk-site-nota">{site.textos?.notaDoContato ?? `Nota da proposta: os canais de atendimento de ${empresa} entram aqui na publicação. Esta página não leva telefone, e-mail nem link de mensagem.`}</p>
        </section>
      </main>

      <footer className="pk-site-rodape">
        <p className="pk-site-marca">{nome}</p>
        {site.fontes.length > 0 && (
          <div>
            <h2>{site.textos?.tituloDasFontes ?? "Domínio atual"}</h2>
            <ul role="list">
              {site.fontes.map((f) => <li key={f}><Fonte fonte={f} /></li>)}
            </ul>
          </div>
        )}
        <p>Proposta de site feita pela Nexyo. Não publicado.</p>
      </footer>
    </div>
  );
}

function Fonte({ fonte }: { fonte: string }) {
  if (!ehEndereco(fonte) || !fonte.startsWith("https://")) return <>{rotuloDaFonte(fonte)}</>;
  return <a href={fonte} target="_blank" rel="noreferrer noopener nofollow">{rotuloDaFonte(fonte)}</a>;
}

/** O antes é a falha observada (com a fonte); o depois, as seções que esta proposta já tem. Nada além disso. */
function AntesDepois({ dados, faixa }: { dados: AntesDepoisDoSite; faixa: string }) {
  return (
    <section id="antes-depois" className="pk-site-secao pk-site-antes" data-secao="antes-depois" data-faixa={faixa} aria-labelledby="pk-antes-titulo">
      <h2 id="pk-antes-titulo">Antes e depois</h2>
      <div className="pk-site-antes-par">
        <div>
          <h3>O site hoje</h3>
          <p className="pk-site-antes-falha">{dados.antes.titulo}</p>
          <p>{dados.antes.evidencia}</p>
          <p className="pk-site-antes-fonte">Observado em <Fonte fonte={dados.antes.fonte} /></p>
        </div>
        <div>
          <h3>Nesta proposta</h3>
          <ul role="list">{dados.depois.map((d) => <li key={d}><Icon name="conferido" size={20} /> {d}</li>)}</ul>
        </div>
      </div>
    </section>
  );
}

/** As iniciais do nome (até 2 letras), para o monograma da composição quando o material não lista serviços. */
const iniciais = (nome: string) =>
  nome.split(/\s+/).filter((p) => /^\p{Lu}/u.test(p)).slice(0, 2).map((p) => p.charAt(0)).join("") || nome.trim().charAt(0).toUpperCase();

/**
 * O herói nunca é bloco de cor vazio (dono, 25/11). O material não traz foto do lead hoje; quando trouxer, ela entra
 * aqui. Sem foto, a composição tipográfica do que o lead faz: o que a IA pôs em `hero.composicao` (serviços ou itens do
 * material, até 4; site antigo: os serviços) com o nome e a cidade; vazia, as iniciais do nome com o nome e a cidade.
 * Tudo é do cadastro ou do texto já conferido pelas travas.
 */
function Composicao({ empresa, local, servicos, monograma }: { empresa: string; local: string | null; servicos: string[]; monograma: string | null }) {
  return (
    <div className="pk-site-hero-composicao" data-heroi-conteudo="composicao">
      {servicos.length > 0
        ? <ul role="list" className="pk-site-hero-oficio">{servicos.slice(0, 4).map((s) => <li key={s}>{s}</li>)}</ul>
        : monograma && <p className="pk-site-hero-monograma" aria-hidden="true">{monograma}</p>}
      <p className="pk-site-hero-assinatura"><strong>{empresa}</strong>{local && <span>{local}</span>}</p>
    </div>
  );
}

function SecaoDoSite({ secao, cta, faixa = "clara", empresa = "", servicos = [], daIa = false }: { secao: Secao; cta: string; faixa?: string; empresa?: string; servicos?: string[]; daIa?: boolean }) {
  const id = ancora(secao);
  switch (secao.tipo) {
    case "hero":
      return (
        <section id={id} className="pk-site-hero" data-secao="hero">
          <div className="pk-site-hero-miolo">
            <div className="pk-site-hero-titulo">
              {secao.local && <p className="pk-site-local"><Icon name="local" size={20} /> {secao.local}</p>}
              <h1>{secao.titulo}</h1>
              {/* a mesma frase não aparece duas vezes no herói (o título pode ser uma frase do site, igual à chamada) */}
              {secao.chamada && !mesmaFrase(secao.chamada, secao.titulo) && <p className="pk-site-hero-chamada">{secao.chamada}</p>}
              {secao.subtitulo && !mesmaFrase(secao.subtitulo, secao.titulo) && !mesmaFrase(secao.subtitulo, secao.chamada) && <p className="pk-site-hero-sub">{secao.subtitulo}</p>}
              <a className="pk-site-cta" href="#contato">{cta} <Icon name="seta-direita" size={20} /></a>
            </div>
            {/* o monograma é decisão da IA (TUDO IA, item 7): sem ele, nenhum; site antigo segue com as iniciais */}
            <Composicao empresa={empresa} local={secao.local} servicos={secao.composicao ?? servicos} monograma={daIa ? secao.monograma ?? null : iniciais(empresa)} />
          </div>
        </section>
      );
    case "sobre":
      return (
        <section id={id} className="pk-site-secao pk-site-sobre" data-secao="sobre" data-faixa={faixa} aria-labelledby="pk-sobre-titulo">
          <h2 id="pk-sobre-titulo">{secao.titulo}</h2>
          <div className="pk-site-texto"><p>{secao.texto}</p></div>
        </section>
      );
    case "cidade":
      return (
        <section id={id} className="pk-site-secao pk-site-cidade" data-secao="cidade" data-faixa={faixa} aria-labelledby="pk-cidade-titulo">
          <h2 id="pk-cidade-titulo">{secao.titulo}</h2>
          <p>{secao.texto}</p>
        </section>
      );
    case "servicos":
      return (
        <section id={id} className="pk-site-secao pk-site-servicos" data-secao="servicos" data-faixa={faixa} aria-labelledby="pk-servicos-titulo">
          <h2 id="pk-servicos-titulo">{secao.titulo}</h2>
          <ul role="list">{secao.itens.map((i) => <li key={i}><Icon name="conferido" size={20} /> {i}</li>)}</ul>
        </section>
      );
    case "destaques":
      return (
        <section id={id} className="pk-site-secao pk-site-destaques" data-secao="destaques" data-faixa={faixa} aria-labelledby="pk-destaques-titulo">
          <h2 id="pk-destaques-titulo">{secao.titulo}</h2>
          <ul role="list">{secao.itens.map((i) => <li key={i}>{i}</li>)}</ul>
        </section>
      );
    case "depoimentos":
      return (
        <section id={id} className="pk-site-secao pk-site-depoimentos" data-secao="depoimentos" data-faixa={faixa} aria-labelledby="pk-depoimentos-titulo">
          <h2 id="pk-depoimentos-titulo">{secao.titulo}</h2>
          {secao.itens.map((d) => (
            <figure key={`${d.autor}-${d.texto}`}>
              <blockquote><p>{d.texto}</p></blockquote>
              <figcaption>{d.autor}</figcaption>
            </figure>
          ))}
        </section>
      );
  }
}

/** A mesma frase, sem diferença de maiúscula, espaço ou pontuação final. */
function mesmaFrase(a: string | undefined, b: string | undefined): boolean {
  const k = (t: string | undefined) => (t ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ").replace(/[\s.!?;:,]+$/u, "").trim();
  return k(a) !== "" && k(a) === k(b);
}
