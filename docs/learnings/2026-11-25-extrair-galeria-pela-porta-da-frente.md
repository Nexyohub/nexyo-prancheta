# Extrair galeria de referência pela porta da frente (designeer.xyz, 25/11)

**Problema:** extrair "tudo" de um catálogo de design para a Prancheta. O catálogo tem grade infinita, painel de detalhe e vídeo no hover.

**O que funcionou:**
1. **Ler o `robots.txt`, o `llms.txt` e o `ai.txt` antes de abrir o DOM.** O site oferecia três coisas:
   - uma API pública paginada (`/api/catalog?collection=X`, com `nextCursor`);
   - uma versão `.md` de cada página;
   - um catálogo `.md` com as 927 páginas.

   Com isso, 927 de 927 páginas saíram sem raspar HTML e sem erro. O `.md` já traz a paleta em hex (5 cores por item), a categoria, o preço e os relacionados.
2. **No navegador, só o que a API não dá:**
   - tokens CSS (`:root` e `.dark`);
   - estilos computados;
   - medidas de grade e de card;
   - easing e duração;
   - prints.
3. **O estudo visual no mesmo formato da F2.** Foram 4 subagentes Sonnet de 45 pôsteres cada, com a lista fechada de conceitos do `11` no briefing. Isso deu 0 slugs fora da lista, e o `consolidar.mjs --visual` aceitou as 169 linhas sem nenhum descarte.
4. **Plug provado numa cópia** (`cp -R referencias` para o scratch, com 1 linha no `consolidar.mjs`). Assim o "como plugar" sai medido e o índice da outra sessão fica intocado.

**Armadilhas:**
- **No zsh, `for x in $VAR` não separa palavras.** O laço rodou uma vez só. Para laço com lista, use `bash` explícito.
- **O Chrome headless (`--screenshot`) trava em página que toca vídeo**, mesmo com `--virtual-time-budget`. Ponha um teto por processo com `perl -e 'alarm 45; exec @ARGV' chrome ...`, use um `--user-data-dir` por captura e mate pelo PID; o hook bloqueia `pkill -f`.
- **O prompt da Prancheta está no teto** (`agentes/lib.mjs`, cerca de 57 mil caracteres). Doc novo de conhecimento entra como consulta, igual ao `12`, e não como anexo.
