# Copiar o código de 8 mil sites de referência para o SSD (Prancheta, 25/11)

**Pedido do dono:** "copiar todos direto e manter tudo organizado no SSD externo dentro de uma pasta exclusiva do agente Prancheta". Antes disso, o acervo tinha só ficha mais link: o `varrer.mjs` lia o HTML e descartava.

**O que ficou:**
- **`/Volumes/PortableSSD/prancheta-acervo/`**, fora do git:
  - `sites/<dominio>/index.html`;
  - `arquivos/` (todo CSS e JS, inclusive os chunks `.mjs` que um importa do outro);
  - `manifesto.json` (URL, hash, tamanho, erro e a lista de mídia);
  - `ficha.json` e `ficha.md`.
- **`espelhar.mjs`** faz a cópia. Retoma de onde parou e respeita o robots.txt.
- **`ficha.mjs`** mede o código. Cerca de 0,2 s por site.
  - Estrutura: títulos na ordem e menu.
  - Cor e tipografia: cores, `font-family` e `@font-face`.
  - Tokens CSS e layout: quebras, raios, sombras.
  - Movimento: keyframes, durações, curvas `cubic-bezier` e `ease:[…]` do Framer Motion, molas `stiffness/damping` e o estado inicial das entradas.
  - Libs.

**Medido no piloto (40 sites):** mediana de 2,4 MB e 18 arquivos por site, máximo de 12 MB. Estimativa para os 8.162 domínios: uns 20 GB.

**Armadilhas:**
1. **O robots.txt dos sites Framer demora até 18 s para responder.** O curl leva 2 s porque não segue o 308. A latência é do servidor, não da máquina, e não tem conserto. Com 12 sites em paralelo, o ritmo era de 5 sites por minuto (27 horas no total). Com 48 em paralelo, passou a 128 por minuto (cerca de 1 hora).
2. **A guarda de robots sem tempo limite trava o trabalhador para sempre.** O `criarGuarda()` usa `fetch` puro. Passe `buscar` com `AbortSignal.timeout`.
3. **Medir o ritmo cedo demais engana.** Logo depois de reiniciar, nenhum dos trabalhadores terminou o primeiro site (robots, mais HTML, mais arquivos). Espere uns 2 minutos antes de comparar.
4. **Regex com `$` sobre `url + tag` concatenados.** Só 6 de 31 `modulepreload` entravam. Teste a extensão no `pathname`, não na string colada.
5. **`style="font-family:&quot;Inter&quot;"`** precisa decodificar a entidade e aceitar aspas na captura. Senão a fonte sai vazia ou como `&quot`.

**Uso:** é só estudo interno. Nada da pasta vai para página de cliente; o `LEIA-ME.md` da pasta diz isso.

**Armadilhas da execução completa (mesmo dia, à tarde):**
6. **Node no Mac + IPv6:** robots/HTML davam timeout no processo e respondiam em 1 s no `curl`. `NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection"` resolveu (o mesmo do deploy da Cloudflare).
7. **Sob load 30, o parse de JS grande segura o event loop** e dispara o timeout de todas as conexões juntas; tempo limite passou a 90 s e 12 conexões. Sucesso foi de 35% para 95%.
8. **`chrome --screenshot` espera o load**, que em Framer sob carga não chega; `chrome-headless-shell` do Playwright + `Page.captureScreenshot` via CDP resolve. O `page.screenshot` do Playwright também trava (espera fontes).
9. **Contagem igual em quase todo site é runtime, não design:** as molas e curvas padrão do Framer e o falso `spline` da ficha.
10. **Lib marcada por palavra solta é runtime, não uso.** Mesmo depois do primeiro conserto, `spline-viewer` casava com `</spline-viewer>` dentro do runtime do Framer (846 sites). Prenda a regex à tag de abertura, URL ou chamada, e confira uma amostra de 1 em 20 vendo qual padrão casou. O erro inverso também existe: a regex estreita demais perdia `jquery-3.5.1.min.<hash>.js` (51 → 85). Confira os dois lados.
11. **Corrigir JSON de IA em lote pode apagar dado.** Um filtro de forma esvaziou as seções de 18 leituras que tinham chaves diferentes. Leia uma amostra das inválidas antes de normalizar, e grave a saída em arquivo novo ou com cópia antes.
12. **Laço serial de 7 mil sites sob load 30 leva horas.** `--parte k/n` em 3 processos, seguido de uma passada sem `--refazer` para juntar o `.jsonl`, evita escrita concorrente no arquivo único.
