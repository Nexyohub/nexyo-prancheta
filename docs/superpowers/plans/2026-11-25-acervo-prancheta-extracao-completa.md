# Acervo da Prancheta: extração completa — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deixar cada site do acervo de referência com quatro coisas no SSD:
- o código completo;
- o print da página;
- a ficha medida do código;
- uma leitura escrita pela IA, documentada.

Tudo fica visível na página do acervo.

**Architecture:** O código só coleta, mede e valida; quem escreve o conhecimento é a IA (regra do dono: "TUDO deve ser IA; o código só valida").
- **Código:** `espelhar.mjs` (já existe) copia, `capturar.mjs` tira os prints, `ficha.mjs` (já existe) mede. `lotes.mjs` divide os sites em lotes, e `validar-leituras.mjs` confere a saída de cada agente.
- **IA:** subagentes Sonnet leem a ficha e o print de um lote e escrevem `leitura.json` e `leitura.md` de cada site.
- **Saída:** `juntar-acervo.mjs` junta tudo num JSONL enxuto para a página do acervo.

**Tech Stack:** Node 20 (ESM, `node:test`), Chrome headless (macOS), subagentes Claude Sonnet.

**Spec:** pedido do dono, 25/11/2026, nesta sessão:
- "extrair todas as peças por completo, todo o código e manter internamente documentado";
- "copiar todos direto e manter tudo organizado no SSD externo dentro de uma pasta exclusiva do agente Prancheta";
- "execute com máximo de agentes possíveis de forma saudável".

Contexto: `docs/learnings/2026-11-25-espelhar-acervo-da-prancheta.md`.

## Global Constraints

- **Pasta única:** `/Volumes/PortableSSD/prancheta-acervo/`, fora do git. No repo entra só código, teste e doc.
- **Uso interno de estudo.** Nada do acervo (código, texto, imagem, logo) vai para página de cliente.
- **Robots.txt respeitado** em toda coleta. Robots indisponível ou proibido vira erro registrado, nunca contorno.
- **Sem gasto pago:**
  - os subagentes rodam na assinatura;
  - o Chrome é o local;
  - nenhuma API paga.
- **Divisão do trabalho:**
  - o código não escreve conhecimento; só mede e valida;
  - a IA não inventa: a leitura só afirma o que está na ficha ou no print;
  - campo sem evidência fica vazio.
- **Conceitos:** só os 18 slugs do doc 11:
  - `minimal-suico`, `produto-ui`, `editorial`, `tipografia-gigante`, `foto-cheia`, `luxo-escuro`;
  - `grade-modular`, `3d-objeto`, `tech-neon`, `gradiente-malha`, `brutalista`, `colagem`;
  - `retro`, `glass`, `video-hero`, `ilustracao`, `bento`, `organico`.
- **Nichos:** só as chaves de `NICHOS` em `referencias/lib.mjs`:
  - `advocacia`, `arquitetura`, `produtoras`, `creators`, `clinicas`, `alimentacao`;
  - `imoveis`, `turismo`, `comercio`, `servicos`, `tech`, `outros`.
- **Idioma:** a leitura sai em pt-BR.
- **Git:**
  - commit atômico na branch `claude/nostalgic-leavitt-2dadec`, sem push;
  - dentro de uma onda paralela, o implementador não commita: quem commita é o orquestrador.
- **Saúde da onda:**
  - no máximo 8 subagentes ao mesmo tempo;
  - lote de 40 sites por agente de leitura;
  - modelo Sonnet;
  - agente que falha tem o lote refeito uma vez, e depois esse lote fica registrado como pendente.

## Review Focus

1. **Site copiado com erro** (`manifesto.estado = "erro"`): fica fora dos lotes e da ficha. A página mostra o motivo, sem leitura.
2. **Agente devolve slug fora da lista, ou JSON quebrado:** `validar-leituras.mjs` recusa a linha e diz o motivo, e o lote volta para refazer. Nada inválido entra em `leituras.jsonl`.
3. **Página que trava o Chrome** (vídeo, loop): o print tem teto de 45 s por processo, e a falha vai para `prints.log.jsonl` sem parar a fila.
4. **Rodar de novo:**
  - `espelhar`, `capturar` e `ficha` pulam o que já existe;
  - `lotes` não refaz lote que já tem `leitura.json` em todos os sites;
  - `juntar` é idempotente.
5. **Página do acervo acima de 16 MB:** `juntar-acervo.mjs` corta os campos longos para caber, e o teste confere o teto.

---

### Task 1: Retentar erros transitórios na cópia

**Files:**
- Modify: `agentes/producao-sites/referencias/espelhar.mjs` (flag `--refazer-erros`, função `erroTransitorio`)
- Test: `agentes/test/espelhar.test.mjs`

**Interfaces:**
- Produces: `export const erroTransitorio = (erro: string|null) => boolean`. Devolve `true` para `timeout`, `rede`, `corpo`, `http-429` e `http-5xx`, e `false` para o resto (`robots`, `redirect-externo`, `http-404`…).

- [ ] **Step 1: Teste.** `erroTransitorio("timeout") === true`, `erroTransitorio("http-503") === true`, `erroTransitorio("http-404") === false`, `erroTransitorio("robots") === false`, `erroTransitorio(null) === false`.
- [ ] **Step 2:** `node --test agentes/test/espelhar.test.mjs`. Esperado: FAIL (`erroTransitorio` não exportada).
- [ ] **Step 3:** Implementar `erroTransitorio`. Com `--refazer-erros`, `principal()` também põe na fila os sites cujo manifesto tem `estado: "erro"` com erro transitório.
- [ ] **Step 4:** Rodar o teste de novo. Esperado: PASS.
- [ ] **Step 5:** Sem commit, porque a tarefa está em onda. Reportar os arquivos tocados.

### Task 2: Print de cada site (`capturar.mjs`)

**Files:**
- Create: `agentes/producao-sites/referencias/capturar.mjs`
- Test: `agentes/test/capturar.test.mjs`

**Interfaces:**
- Consumes: `sites/<dominio>/manifesto.json` com `estado: "ok"` e `html.url`.
- Produces:
  - `sites/<dominio>/print-1440.jpg` e `print-390.jpg`;
  - uma linha por site em `<destino>/prints.log.jsonl`: `{dominio, ok: boolean, erro: string|null}`;
  - `export function comandoDoPrint({ chrome: string, url: string, largura: number, altura: number, saida: string, perfil: string }): string[]`, o argv completo.

- [ ] **Step 1: Teste.**
  - `comandoDoPrint({chrome:"/c", url:"https://a.com/", largura:1440, altura:2400, saida:"/t/p.png", perfil:"/t/u"})`:
    - começa com `["perl","-e","alarm 45; exec @ARGV","/c"]`;
    - contém `"--headless=new"`, `"--window-size=1440,2400"`, `"--screenshot=/t/p.png"`, `"--user-data-dir=/t/u"` e `"--hide-scrollbars"`;
    - termina com `"https://a.com/"`.
  - Com `largura:390`, contém `"--window-size=390,2400"`.
- [ ] **Step 2:** `node --test agentes/test/capturar.test.mjs`. Esperado: FAIL.
- [ ] **Step 3: Implementar `capturar.mjs`.**
  - Flags: `--destino` (padrão `/Volumes/PortableSSD/prancheta-acervo`), `--paralelos 4`, `--limite N`, `--so dominio`.
  - Chrome: `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`.
  - Altura: 2400.
  - Para cada largura:
    - um `--user-data-dir` temporário por captura, apagado no fim;
    - captura em PNG;
    - conversão para JPG de qualidade 70 com `sips -s format jpeg -s formatOptions 70` e remoção do PNG.
  - Pula o site que já tem os dois JPG.
  - Um log por site.
  - Nunca `pkill`: o `alarm` do perl encerra o processo.
- [ ] **Step 4:** Rodar o teste. Esperado: PASS. Depois, `node capturar.mjs --so goodspeed.studio`. Esperado: os dois JPG existem e cada um passa de 20 KB.
- [ ] **Step 5:** Sem commit (onda). Reportar os arquivos.

### Task 3: Lotes e validação das leituras por IA

**Files:**
- Create: `agentes/producao-sites/referencias/lotes.mjs`
- Create: `agentes/producao-sites/referencias/validar-leituras.mjs`
- Create: `agentes/producao-sites/referencias/LEITURA-PROMPT.md` (o briefing do agente de leitura)
- Test: `agentes/test/leituras.test.mjs`

**Interfaces:**
- Consumes:
  - `CONCEITOS` (os 18 slugs) e `NICHOS` (de `lib.mjs`);
  - `sites/<d>/ficha.md`, `sites/<d>/print-1440.jpg` (opcional) e `manifesto.json`.
- Produces:
  - `export const CONCEITOS: string[]` em `validar-leituras.mjs` (os 18 slugs, nesta ordem).
  - `export function validarLeitura(obj: unknown, dominio: string): { ok: true, leitura: Leitura } | { ok: false, motivos: string[] }`.
  - `export function montarLotes(dominios: string[], tamanho: number): string[][]`. Mantém a ordem; o último lote pode ser menor.
  - `lotes.mjs` escreve `<destino>/lotes/NNN.txt`, um domínio por linha, NNN com 3 dígitos. Entram só os sites `ok` com `ficha.md` e sem `leitura.json`. O tamanho padrão é 40.
  - `validar-leituras.mjs <destino>`:
    - valida cada `sites/<d>/leitura.json`;
    - reescreve `<destino>/leituras.jsonl` só com as válidas;
    - grava os motivos das inválidas em `<destino>/leituras-invalidas.jsonl`;
    - imprime `{validas, invalidas}`.
- **`Leitura`** (cada campo com seu limite):
  - `dominio`: string, igual ao da pasta;
  - `resumo`: string de 40 a 400 caracteres;
  - `tipo_de_site`: string de até 60;
  - `secoes`: de 1 a 15 itens `{nome, funcao}`, cada string com até 80;
  - `sistema`: `{cores, tipografia, forma}`, cada um com até 200;
  - `movimento`: até 8 strings, cada uma com até 160;
  - `tecnica`: até 8 strings, cada uma com até 160;
  - `aprender`: de 2 a 6 strings, cada uma com até 200;
  - `nichos`: de 1 a 4 slugs de `NICHOS`;
  - `conceitos`: de 0 a 3 slugs de `CONCEITOS`;
  - `evitar`: string de até 200, ou `null`;
  - `base`: `"ficha"` ou `"ficha+print"`.

- [ ] **Step 1: Testes.**
  - Uma leitura completa e válida passa (`ok: true`).
  - Com `conceitos: ["neon"]`, falha com motivo contendo `conceitos`.
  - Com `nichos: []`, falha.
  - Com `dominio` diferente do esperado, falha.
  - Um campo a mais é removido da leitura devolvida, sem falhar.
  - `montarLotes(["a","b","c"], 2)` dá `[["a","b"],["c"]]`.
  - `CONCEITOS.length === 18`.
- [ ] **Step 2:** `node --test agentes/test/leituras.test.mjs`. Esperado: FAIL.
- [ ] **Step 3: Implementar** `validar-leituras.mjs` e `lotes.mjs`.
- [ ] **Step 4: Escrever `LEITURA-PROMPT.md`.** É o briefing que o orquestrador cola para cada agente de leitura. Ele diz:
  - **Para cada domínio do lote:**
    - ler `sites/<d>/ficha.md`;
    - ler o `print-1440.jpg`, se existir;
    - escrever `sites/<d>/leitura.json`, no esquema exato de `Leitura`;
    - escrever `sites/<d>/leitura.md`: o mesmo conteúdo em prosa, com títulos.
  - **Regras:**
    - só afirmar o que a ficha ou o print mostram;
    - curvas, durações e molas citadas com o valor da ficha;
    - nenhum texto do site copiado além do nome de seção;
    - pt-BR;
    - slugs só das listas.
  - **Ao terminar:** rodar `node validar-leituras.mjs <destino>`, corrigir os inválidos do lote e devolver `{lote, escritas, invalidas}`.
- [ ] **Step 5:** Rodar o teste. Esperado: PASS.
- [ ] **Step 6:** Sem commit (onda). Reportar os arquivos.

### Task 4: Juntar o acervo para a página

**Files:**
- Create: `agentes/producao-sites/referencias/juntar-acervo.mjs`
- Test: `agentes/test/juntar-acervo.test.mjs`

**Interfaces:**
- Consumes: `manifesto.json`, `ficha.json` e `leitura.json` de cada site, mais o `prints.log.jsonl`.
- Produces:
  - `export function resumoDoSite({ manifesto, ficha, leitura, temPrint }): ResumoDoSite`, com:
    - `{dominio, estado, erro, bytes, arquivos, pasta}`;
    - `ficha`: um recorte com estrutura (até 20), cores (até 10), fontes (até 6) e movimento (os 3 primeiros de cada lista);
    - `quebras` (até 6) e `libs`;
    - `leitura` (inteira ou `null`) e `temPrint`.
  - `juntar-acervo.mjs <destino> <saida.json>` grava um array de `ResumoDoSite`. Se passar de 15 MB, corta `ficha.estrutura` para 8 e, se ainda não couber, tira `leitura.secoes`. Imprime os bytes finais.

- [ ] **Step 1: Testes.**
  - `resumoDoSite` com uma ficha de 30 títulos devolve 20.
  - Com `leitura: null`, devolve `leitura: null`.
  - Com manifesto em `estado: "erro"`, devolve `ficha: null` e o erro.
  - A `pasta` é `/Volumes/PortableSSD/prancheta-acervo/sites/<dominio>`.
- [ ] **Step 2:** `node --test agentes/test/juntar-acervo.test.mjs`. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar o teste. Esperado: PASS.
- [ ] **Step 5:** Sem commit (onda). Reportar os arquivos.

### Task 5: Orquestrador commita a onda de código

- [ ] **Step 1:** Rodar `node --test agentes/test/espelhar.test.mjs agentes/test/capturar.test.mjs agentes/test/leituras.test.mjs agentes/test/juntar-acervo.test.mjs`. Esperado: tudo PASS.
- [ ] **Step 2:** Um commit por tarefa (1 a 4), cada um com `git add` só dos caminhos da tarefa.

### Task 6: Execução — cópia, prints e fichas (código, em segundo plano)

- [ ] **Step 1:** Esperar o `espelhar.mjs --conexoes 48`, que já está rodando, terminar. Depois rodar `node espelhar.mjs --refazer-erros --conexoes 24`.
- [ ] **Step 2:** `node ficha.mjs`. Esperado: `fichas` igual ao número de manifestos `ok`.
- [ ] **Step 3:** `node capturar.mjs --paralelos 4`, em segundo plano. A leitura por IA não espera os prints: lote sem print sai com `base: "ficha"`.

### Task 7: Execução — leituras por IA em ondas de 8 agentes

- [ ] **Step 1:** `node lotes.mjs`. Esperado: cerca de 190 lotes de 40 em `<destino>/lotes/`.
- [ ] **Step 2:** Rodar as ondas: cada uma com 8 agentes Sonnet, um lote cada, com o briefing `LEITURA-PROMPT.md` e "você está numa onda, não commite (não há nada a commitar: a saída é no SSD)".
- [ ] **Step 3:** Depois de cada onda, `node validar-leituras.mjs`. Lote com inválidas volta uma vez na onda seguinte.
- [ ] **Step 4:** Ao fim, `{validas, invalidas}` e a lista de lotes pendentes vão para `<destino>/LEIA-ME.md`.

### Task 8: Página do acervo e relato

- [ ] **Step 1:** `node juntar-acervo.mjs /Volumes/PortableSSD/prancheta-acervo <scratch>/art/acervo.json`.
- [ ] **Step 2:** Na página do acervo, o detalhe de cada site ganha três blocos e a lista ganha um filtro:
  - "Código guardado": pasta, quantos arquivos, KB e se há print;
  - "Ficha medida": o recorte;
  - "Leitura da IA": resumo, seções, sistema, movimento, técnica, o que aprender, nichos e conceitos;
  - o filtro "com leitura" na lista.
  
  Republicar no mesmo URL.
- [ ] **Step 3:**
  - atualizar `LEIA-ME.md` do acervo com os números finais;
  - atualizar a nota de aprendizado e `esperando-dono.json`;
  - commit do que mudou no repo;
  - relato ao dono e ao coordenador.
