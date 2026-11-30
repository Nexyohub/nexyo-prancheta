import { Icon } from "@/components/ds/icons";
import { estadoDoItem, type Presenca } from "@/lib/pacotes/presenca";
import type { DirecaoSemSite } from "@/lib/pacotes/validar-direcao-sem-site.rota";
import { atributosDaDirecao } from "../_pacote/direcao-das-pecas";

/**
 * O diagnóstico da presença (`/p/<token>/presenca`). Modelo fechado: o nome do lead, o @, o checklist de cinco itens (só o
 * estado medido por código) e, quando a bio tem, o bloco "O que a bio diz" com frases inteiras dela que a IA escolhe e o código
 * confere (`direcao.citacoes`; some quando vazio). Frase de legenda de post (`direcao.fontes`) leva a marca "de um post" e o
 * título vira "O que o perfil diz". Desde 25/11 os textos (título, subtítulo, título do bloco, marca de post e nome dos itens)
 * são escritos pela IA em `direcao.textos`; os fixos ficam só para as páginas gravadas antes. Fora essas frases e a apresentação, nada do que o lead escreveu entra: nem foto,
 * nem post, e WhatsApp e e-mail aparecem só como "identificado" ou não.
 *
 * `direcao` (obrigatória, já conferida por `lerDirecaoSemSite`): o design próprio do lead. Ela define cor, fonte, layout, a
 * ordem dos itens, o título e a frase de apresentação; o conteúdo observado não muda. Não existe página sem direção: quem
 * chama dá 404 antes de chegar aqui.
 */
export function PresencaPagina({ presenca, direcao }: { presenca: Presenca; direcao: DirecaoSemSite }) {
  // `textos`: escritos pela IA (toda direção nova). Sem eles, a página é de antes de 25/11 e mostra os textos de então.
  const t = direcao.textos;
  const itens = [...presenca.itens].sort((a, b) => direcao.ordemPresenca.indexOf(a.id) - direcao.ordemPresenca.indexOf(b.id));
  return (
    <div className="pk pk-peca" data-peca="presenca" {...atributosDaDirecao(direcao)}>
      <p className="pk-faixa" role="note">Diagnóstico feito pela Nexyo para <strong>{presenca.nome}</strong><span> · só informação pública</span></p>
      <main className="pk-peca-miolo">
        <header className="pk-peca-cab">
          <p className="pk-peca-arroba">@{presenca.handle}{presenca.segmento ? ` · ${presenca.segmento}` : ""}</p>
          <h1>{t ? t.titulo : direcao.rotulos?.tituloPresenca}</h1>
          {direcao.apresentacao && <p className="pk-peca-apresentacao">{direcao.apresentacao}</p>}
          <p className="pk-peca-sub">{t ? t.subtitulo : `O que encontramos na bio e nas informações públicas do perfil de ${presenca.nome}.`}</p>
        </header>
        <ul className="pk-checklist" role="list">
          {itens.map((i) => (
            <li key={i.id} className="pk-check" data-tem={i.tem ? "sim" : "nao"} data-item={i.id}>
              <span className="pk-check-marca" aria-hidden="true"><Icon name={i.id === "seguidores" ? "circulo" : i.tem ? "conferido" : "menos"} size={20} /></span>
              <div className="pk-check-texto">
                <h2>{t ? t.itens[i.id] : i.rotulo}</h2>
                <p className="pk-check-estado">{estadoDoItem(i.id, i.tem, i.faixa)}</p>
              </div>
            </li>
          ))}
        </ul>
        {direcao.citacoes.length > 0 && (
          <section className="pk-bio-diz" aria-labelledby="pk-bio-diz-titulo">
            <h2 id="pk-bio-diz-titulo">{t ? t.tituloBloco : direcao.fontes?.includes("post") ? "O que o perfil diz" : "O que a bio diz"}</h2>
            <ul role="list">{direcao.citacoes.map((c, i) => (
              <li key={c}><q>{c}</q>{direcao.fontes?.[i] === "post" && <span className="pk-bio-diz-fonte"> {t ? t.marcaPost : "de um post"}</span>}</li>
            ))}</ul>
          </section>
        )}
        <p className="pk-peca-nota">Baseado só na bio{direcao.fontes?.includes("post") ? ", em posts públicos" : ""} e nas informações públicas do cadastro: os botões de contato do perfil não foram lidos. Não avalia o negócio e não promete resultado.</p>
      </main>
      <footer className="pk-peca-rodape"><p>Preparado pela Nexyo.</p></footer>
    </div>
  );
}
