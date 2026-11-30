import { Icon } from "@/components/ds/icons";
import type { PaginaDeLinks } from "@/lib/pacotes/links-bio";
import type { DirecaoSemSite, RotulosSemSite } from "@/lib/pacotes/validar-direcao-sem-site.rota";
import { atributosDaDirecao } from "../_pacote/direcao-das-pecas";

const ROTULO_DO_BOTAO: Record<string, keyof RotulosSemSite> = { instagram: "botaoInstagram", contato: "botaoContato", servicos: "botaoServicos" };

/**
 * A página de links proposta (`/p/<token>/links`): a prévia de como o perfil poderia ter uma página de links. O único
 * link é o perfil do Instagram do próprio lead; os outros botões não têm `href`, saem com `aria-disabled` e o selo
 * "na versão final". Nunca um destino falso.
 *
 * `direcao` (obrigatória, já conferida por `lerDirecaoSemSite`): define cor, fonte, layout, a ordem e o estilo dos botões, os
 * rótulos (de lista fechada) e a frase de apresentação. Os destinos não mudam. Não existe página sem direção (404 antes).
 */
export function LinksPagina({ pagina, direcao }: { pagina: PaginaDeLinks; direcao: DirecaoSemSite }) {
  const botoes = [...pagina.botoes].sort((a, b) => direcao.blocosLinks.indexOf(a.id as never) - direcao.blocosLinks.indexOf(b.id as never))
    // `textos.botoes`: escritos pela IA (toda direção nova); `rotulos`: lista fechada das páginas de antes de 25/11.
    .map((b) => ({ ...b, rotulo: direcao.textos?.botoes[b.id as keyof NonNullable<DirecaoSemSite["textos"]>["botoes"]] ?? (ROTULO_DO_BOTAO[b.id] && direcao.rotulos ? direcao.rotulos[ROTULO_DO_BOTAO[b.id]] : b.rotulo) }));
  return (
    <div className="pk pk-peca" data-peca="links" {...atributosDaDirecao(direcao)}>
      <p className="pk-faixa" role="note">Prévia da Nexyo para <strong>{pagina.nome}</strong><span> · modelo, não publicado</span></p>
      <main className="pk-peca-miolo pk-peca-miolo--estreito">
        <header className="pk-peca-cab pk-links-cab">
          <span className="pk-links-avatar" aria-hidden="true">{direcao.textos ? direcao.textos.avatar : pagina.nome.slice(0, 1).toUpperCase()}</span>
          <h1>{pagina.nome}</h1>
          <p className="pk-peca-arroba">@{pagina.handle}{pagina.segmento ? ` · ${pagina.segmento}` : ""}</p>
          {direcao.apresentacao && <p className="pk-peca-apresentacao">{direcao.apresentacao}</p>}
        </header>
        <ul className="pk-links" role="list">
          {botoes.map((b) => (
            <li key={b.id} data-bloco={b.id}>
              {b.href ? (
                <a className="pk-link-botao" href={b.href} target="_blank" rel="noreferrer noopener nofollow">
                  <span>{b.rotulo}</span><Icon name="externo" size={20} />
                </a>
              ) : (
                <span className="pk-link-botao pk-link-botao--inativo" role="link" aria-disabled="true">
                  <span>{b.rotulo}</span><span className="pk-link-selo">{b.selo}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
        <p className="pk-peca-nota">Modelo de como a página de links poderia ficar. Só o botão do Instagram está ligado.</p>
      </main>
      <footer className="pk-peca-rodape"><p>Preparado pela Nexyo.</p></footer>
    </div>
  );
}
