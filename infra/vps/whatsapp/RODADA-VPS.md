# RODADA-VPS — W1: a pilha do WhatsApp do Hub sai do Mac

Rodada 2 (27/11 ~21h, Forja, Opus 5.5), depois da reprovação do Escudo Hub (atlas.md 19:59 e 20:00). Rodada 4 (28/11, Opus
5.5) depois da Muralha 00:22: troca de dono só com a ponte parada e `fila 0, emEnvio 0, saida 0` (3.0.1), gatilho de nome
próprio 20270391, ensaio do B4 refeito (3.1).
**Nada aqui foi instalado, ligado, parado, aplicado nem copiado.** Cada corte precisa de nova revisão do Escudo Hub
(modelo diferente de Opus) e das exceções da seção 7. Medições na seção 8.

## 0. O que muda de lugar (e o que não)

| launchd do Mac | O que é | Destino |
|---|---|---|
| `br.com.nexyohub.whatsapp-abertura` | `agendar_whatsapp.py 20`, seg–sex 08:55, só Supabase | VPS: `nexyo-wa-agendar.timer` com o **script novo** deste diretório (corte A). Ou aposentar: seção 2.0 |
| `br.com.nexyohub.wa-ponte` | ponte do Hub, whatsapp-web.js + Chrome, sessão em `~/servicos/wa-webjs-teste/.auth` | VPS: `nexyo-wa-ponte.service` (corte P), se o dono aceitar o risco do IP (8.3) |
| `br.com.nexyohub.agentes` | daemon do `claude -p` (Helena, revisora, prancheta) | VPS: `nexyo-wa-agentes.service` (corte G), só com login de assinatura feito pelo dono na VPS. Recomendo **ficar no Mac** por ora (8.1) |
| `com.nexyo.wa-akg`, `com.nexyo.wa-akg-pg`, `com.nexyo.wa-tunnel`, `com.nexyo.wa-ponte` | pilha do **painel DNA**, não serve ao Hub (wa-akg com 0 sessões) | **Fora da W1 e não se desliga.** O "Pronto" do bloco W1 falava em 4 serviços: a mudança de escopo para 3 é decisão da coordenação (Escudo N9) |
| `com.toby.servidor` e o Instagram pelo macworkspace | precisam da tela | **Ficam no Mac** |

Ordem: **A → P → G**, um por janela, cada um com prova de pronto e volta próprias.

## 1. Regras de todo corte

- **Janela fora de seg–sex 9h–19h.** A ponte fica fora o menor tempo possível: a Helena atende 24 h.
- **Quem executa:** `launchctl` é proibido a bot (CLAUDE.md regra 4 e brief); instalar/ligar na VPS também. Cada corte tem
  executor nomeado pela coordenação e o dono ou alguém com sessão gráfica no Mac **acordado** durante a janela.
- **Env só depois da revisão do Escudo Hub.** O dono decidiu (27/11, item 160) não trocar a `SUPABASE_SERVICE_ROLE_KEY`.
  Vale: só as variáveis necessárias, filtradas por nome, em arquivo 0600; ninguém abre, imprime ou procura o trecho exposto.
- Segredo vai à VPS só como arquivo `root:root 0600`, filtrado por **nome** (tabela 1.1), sem abrir nem imprimir:
  `grep -E '^(HUB_URL|PONTE_SEGREDO|PONTE_INSTANCIA|PONTE_TETO)=' ~/.nexyo/hub-ponte.env | ssh reluz-vps 'install -m 600 -o root -g root /dev/stdin /etc/nexyo-wa/ponte.env'`.
  Conferência só por nomes: `cut -d= -f1 /etc/nexyo-wa/ponte.env | sort`.
- `.auth` e `estado.json` são credencial de sessão e dado pessoal: só em `/var/lib/nexyo-wa/ponte` (0700, `StateDirectoryMode`).
- Na VPS mexe-se só em `/opt/nexyo-wa`, `/opt/nexyo-agentes`, `/etc/nexyo-wa`, `/var/lib/nexyo-wa*` e nas unidades
  `nexyo-wa-*`. Nada do Reluz, Repica, ViceCut, Caddy, Orca (W2) nem `nexyo-hub*`.
- Preparo comum (uma vez, sem ligar nada): `useradd --system --home /var/lib/nexyo-wa --shell /usr/sbin/nologin nexyo-wa`;
  `/opt/nexyo-wa/` recebe `portao.sh` (0755), `conferir-dono.mjs`, `caminhos-ponte.env`, `agendar_whatsapp.py.sha256`
  (0644, root); `bash teste-portao.sh` e `python3 -I teste_agendar.py` **na VPS**; `systemd-analyze verify` das 4
  unidades antes de copiá-las a `/etc/systemd/system/`. Instalar unidade não é ligar: sem o liberado nada sobe.

### 1.1 Variáveis por serviço (só NOMES; lidos no código)
| serviço | arquivo na VPS | vão | NÃO vão |
|---|---|---|---|
| ponte (wwebjs) | `/etc/nexyo-wa/ponte.env` | `HUB_URL` `PONTE_SEGREDO` `PONTE_INSTANCIA` `PONTE_TETO` | `WA_AKG_*` e `PONTE_PORTA` (só modo waakg); `PONTE_ESTADO` `PONTE_GATEWAY` `WWEBJS_*` `PONTE_HOST` vêm de `caminhos-ponte.env`; `PONTE_PAREAR_NUMERO` nunca |
| agendador | `/etc/nexyo-wa/agendar.env` | `CRM_SUPABASE_URL` `CRM_SUPABASE_SERVICE_KEY` | o resto do `.env.local` |
| agentes | `/etc/nexyo-wa/agentes.env` | `HUB_URL` `HUB_AGENTE_TOKEN` `HUB_MCP_BANCO` `SUPABASE_URL` `SUPABASE_SERVICE_ROLE_KEY` `PRANCHETA_PARALELO` | `CRM_SUPABASE_*` (só o aprendizado); `HUB_PROVAS` (caminho, vem da unidade + o arquivo de cases); `ANTHROPIC_*`, `CLAUDE_CODE_USE_*` nunca; `SCRAPECREATORS_*` nunca à VPS (`agentes/perfil-instagram.mjs:20`, usado por `sem-site.mjs`: sem a chave, esse trabalho falha fechado na VPS) |

O agendador leva a service key (acesso total ao banco): o "mínimo" ainda é a chave mestra (Escudo N5). Chave restrita
seria chave nova: decisão do dono.

### 1.2 Mac desligado de verdade (RunAtLoad + KeepAlive)
`bootout` sozinho não basta: no próximo login o launchd carrega o plist e sobe uma segunda ponte. Proposta (depende de
exceção, 7.1/7.2), sem apagar nem mover o plist:
```bash
U=gui/$(id -u); S=br.com.nexyohub.wa-ponte          # ou ...agentes / ...whatsapp-abertura
launchctl disable $U/$S && launchctl bootout $U/$S
launchctl print-disabled $U | grep "$S"   # prova 1: => disabled (ou true)
launchctl print $U/$S                     # prova 2: Could not find service
pgrep -fl whatsapp-ponte-hub/app/ponte.mjs # prova 3: vazio
```
**Prova pós-reinício é obrigatória** (Escudo N6): na primeira reinicialização do Mac depois do corte, repetir as 3 provas
e registrar. Que o `disable` sobrevive a login/reinício é o comportamento documentado do launchd: **não testado**.
O `disable` não segura execução à mão (`node ponte.mjs`, `iniciar.sh`) nem um `enable` posterior: para a ponte, quem
segura é o dono da instância no Hub (3.0).
Desfazer: `launchctl enable $U/$S && launchctl bootstrap $U ~/Library/LaunchAgents/$S.plist`.

## 2. Corte A — agendador

### 2.0 Quem revisa o texto (Escudo B2)
- O agendador antigo (`~/servicos/hub-whatsapp/agendar_whatsapp.py:33-36`) **aprova o próprio texto**. Sem essa linha,
  o WhatsApp não devolve `sem_revisao`: o gatilho `hub_piloto_contatos_revisao` (20261225_hub_piloto_cadeia.sql:370-382)
  lança P0001 e o script, sem `try`, morre na primeira (medido pelo Escudo).
- **Quem revisa de verdade é o ciclo do piloto**: a Helena escreve e a revisora Sonnet revisa pela assinatura (daemon),
  com a régua de `lib/piloto/texto.ts`/`revisao.ts`, e grava em `hub_piloto_revisoes` (`lib/piloto/ciclo.ts:1279` →
  `ciclo.servidor.ts:180`). O ciclo já faz a abertura "só abordagem" (20270129) e anda em toda puxada vazia da ponte
  (`app/api/canais/ponte/baileys/fila/route.ts`, `enviarUmaDoPiloto`) e no timer `nexyo-hub-cron-piloto` da VPS.
- Os textos de `crm_leads.abordagem` vêm da prospecção, que pela regra do repo **não escreve mensagem** (CLAUDE.md,
  Prospecção). Ninguém os revisa, e mandá-los à revisora seria pôr texto que não é da Helena na rua.
- **Implementado** (`agendar_whatsapp.py` deste diretório, proposta para substituir o do Mac): não grava revisão; só agenda
  texto que já tem revisão aprovada **e de revisor real** (recusa `coordenacao…`, `regras` e revisor = autor), conferida
  por `hub_piloto_revisao_valida`; `--conferir` devolve `sem_revisao` quando não há revisão (nunca "conferido");
  similaridade medida com a mesma régua do TS (Jaccard de trigramas, igual em 4 pares de teste) contra
  `hub_piloto_textos_recentes`; erro HTTP de um lead não derruba a rodada; carimbo de teto do dia; filtro de lead antigo e
  standby; e antes de ler lead confere **no banco** a 0151 (`hub_piloto_lead_barrado`) e a 0156
  (`hub_piloto_tag_standby`) — sem as duas, não faz nada (Escudo N2). `teste_agendar.py` 9/9 com banco falso.
- **Consequência que a coordenação precisa decidir:** com o script novo, a abertura por `crm_leads.abordagem` agenda **zero**
  (nenhum desses textos tem revisão real). A abertura real passa a ser só a do ciclo. Recomendo **aposentar** o
  `br.com.nexyohub.whatsapp-abertura` em vez de levá-lo à VPS; o script novo fica como a versão segura, caso o dono
  queira mantê-lo. A decisão de segunda 08:55 sobre a rotina atual (item 107) continua com a coordenação.

### Antes
1. Decisão 2.0 (levar ou aposentar). Se levar: copiar `agendar_whatsapp.py` e `agendar_whatsapp.py.sha256` deste
   diretório; o portão recusa qualquer outro arquivo (hash, Escudo N1). O portão é lembrete, não cofre: root passa por cima.
2. 20270151 (`whatsapp_standby_antigo`, nome inteiro: há outra 20270151 da Helena) e 20270156 aplicadas com backup; o script
   confere sozinho no banco a cada rodada. Antes, consulta só leitura com saída registrada no atlas.md:
   `select public.hub_piloto_lead_barrado(null, '2026-01-01'), public.hub_piloto_tag_standby(array['standby'])` → `lead_antigo | t`.
3. Ritmo: o timer instalado faz **só seg–sex 08:55** (o de hoje). A repetição a cada 2 min das 9h às 19h está em
   `nexyo-wa-agendar-2min.conf.proposta` e **muda o ritmo de envio a lead**: só com OK do dono (Escudo N7).

### Corte (fora de 9–19h, fora de 08:55)
1. Mac: 1.2 com `br.com.nexyohub.whatsapp-abertura` (exceção 7.2).
2. VPS: script + hash em `/opt/nexyo-wa/`; `agendar.env` por nome; `daemon-reload`; `touch /etc/nexyo-wa/liberado/agendar`;
   `systemctl enable --now nexyo-wa-agendar.timer`.
3. Rodada seca, se o Escudo pedir: `systemd-run --wait -p User=nexyo-wa -p EnvironmentFile=/etc/nexyo-wa/agendar.env python3 -I /opt/nexyo-wa/agendar/agendar_whatsapp.py 20 --conferir`
   (só contagens; `sem_revisao` é a resposta esperada para texto da prospecção).

### Pronto
`systemctl list-timers nexyo-wa-agendar.timer` com a próxima seg 08:55; depois do disparo, `journalctl -u nexyo-wa-agendar`
com o JSON de contagens; no banco, nenhuma revisão nova com revisor `coordenacao…`.

### Voltar
VPS: `systemctl disable --now nexyo-wa-agendar.timer; rm /etc/nexyo-wa/liberado/agendar`. Mac: desfazer 1.2. (Volta ao
script antigo, que aprova o próprio texto: só com decisão do dono.)

## 3. Corte P — ponte do Hub

### 3.0 A trava entre Mac e VPS (Escudo B3; rodada 3: 21:27 B1, B2, B4) — implementada, migrações NÃO aplicadas
- `canais_instancias.ponte_dono` (migração **20270301**): `null` = qualquer ponte nas rotas (o de hoje; aplicar não
  muda nada), `mac` = só a ponte **sem** `host` (a instalada no Mac não manda), `vps` = só `host=vps`. `?host=` vazio é
  host inválido, nunca Mac.
- **20270322** (B1) e **20270391** (Muralha BQ2): só o servidor (service role/postgres sem JWT de sessão) muda `ponte_dono`
  e `ponte_dono_em`. A 0391 põe isso num gatilho de **nome próprio** (`canais_instancias_ponte_dono_so_servidor`, função
  `hub_ponte_dono_so_servidor`), que a 20261121 reaplicada não recria nem derruba; barra também função SECURITY DEFINER
  chamada pela sessão. As duas recusam aplicar sem a 20270301 e sem `ponte_dono` em `hub_ponte_instancia`.
- **Reaplicar migração antiga** (20261121, 20261231 ou qualquer uma que redefina `hub_ponte_instancia`): ela tira o
  `ponte_dono` do RPC. O Hub não abre a trava por isso (`lib/canais/ponte-auth.ts`, `donoSemRpc`: com a coluna, vale o
  dono gravado na tabela e o log acusa "reaplicar a 20270301"; erro na leitura = 500). Mesmo assim, depois de QUALQUER
  migração antiga, reaplicar **0301, 0322 e 0391** nessa ordem e conferir no banco (só leitura):
  `select position('ponte_dono' in pg_get_functiondef('public.hub_ponte_instancia(uuid)'::regprocedure)) > 0 as rpc_ok,
  (select count(*) from pg_trigger where tgname = 'canais_instancias_ponte_dono_so_servidor' and not tgisinternal) as gatilho;`
  → `rpc_ok = t`, `gatilho = 1`. A 20261121 redefine outras funções (ex. `hub_ponte_puxar`): reaplicá-la é decisão da
  coordenação com a lista do que vem depois, não rotina.
- A ponte da VPS manda `host=vps` **na URL**, que já entra na assinatura HMAC: **nenhuma chave nova**; host acrescentado
  depois de assinar dá 401. `/fila`, `/webhook` e `/dono` respondem **403** à outra ponte.
- `/dono` devolve `{ ok, dono, sou_dona }` com o dono **gravado** (B2). O portão da VPS só sobe com `sou_dona: true` e
  `dono = 'vps'`: **dono nulo não sobe a VPS** (UPDATE esquecido ou com 0 linhas = VPS parada, não duas pontes).
- Portão (B4, `nexyo-wa-ponte.service`): só o código **10** do `conferir-dono` (o Hub respondeu: 403 ou dono gravado
  diferente de `vps`) vira "não sou a dona": o portão sai 1 e o systemd pula a unidade **sem repetir**. Todo o resto
  (Hub fora, 5xx, **401**, env incompleto, **exceção do Node** no portão, saída 1 de erro) é "não deu para saber": tenta
  por ~240 s dentro do `conferir-dono` e o portão sai 255 = falha, e o `Restart=always` repete (cada rodada ~4 min, o
  `StartLimitBurst` não se esgota). **Não provado em systemd real**: ensaio em 3.1.
- Fila local velha (ponte do **repo**, `ferramentas/whatsapp-ponte`): item que veio do disco, que ficou na fila durante
  um 403 (inclusive o que já estava em mãos e levou 403 no próprio `verificado`, Muralha N1) ou que foi puxado há mais de
  5 min **não sai**: volta ao Hub como `falhou` recuperável (`fila_velha`) e só sai de novo se o Hub o oferecer outra vez
  (dono, descadastro, janela e teto conferidos de novo). Item que veio no estado de **outra máquina** (o estado grava
  `origem`) volta como falha **não** recuperável: o Hub não o reoferece (N5). Sonda 403 da Muralha: 7/7 casos com 0 envio.
- A **instalada** (e a cópia da VPS com o `ponte-host.patch`) **ainda envia a fila velha** (sonda 403: caso 5 = 1 envio,
  6b = 3; `fila-velha-sonda.test.mjs`: 7 de 8 casos enviam). A regra está pronta para ela em `ponte-fila-velha.patch`
  (proposta, NÃO aplicada; vai depois do `ponte-host.patch`; com os dois, a sonda 403 dá 7/7 com 0 e a sonda nova 8/8).
  Com ou sem o patch, **vale 3.0.1**.
- Janela entre o 200 do `verificado` e o envio: **não é de milissegundos**; cabem a leitura do perfil no 1º contato (até
  90 s) e o digitando (até 8 s). A ponte do repo e o `ponte-fila-velha.patch` perguntam ao Hub de novo (`/dono`, assinado)
  logo antes de gravar `emEnvio`: 403 = não envia e o item volta velho; sem resposta = não envia agora. O que sobra é a
  duração do próprio envio (o digitando, até 8 s); fechar de vez exigiria concessão com prazo no Hub (não feito).

### 3.0.1 Antes de QUALQUER troca de dono (corte, volta e desistência) — passo obrigatório
A ponte que tem o estado (a que é dona agora e a que vai ficar com o estado) tem de estar **parada** (Mac: `launchctl print
…wa-ponte` sem `pid` e `pgrep -fl whatsapp-ponte-hub/app/ponte.mjs` vazio; VPS: `systemctl is-active nexyo-wa-ponte` =
`inactive` ou `failed`, nunca `activating`, e `pgrep -u nexyo-wa -f ponte.mjs` vazio) e `node contar-estado.mjs <estado>`
tem de dar **`fila 0, emEnvio 0, saida 0`** (saída 0). Sem isso, **o dono não muda**. Se não der:
1. `fila` ou `emEnvio` ≠ 0: `node zerar-estado.mjs <estado> <estado>.zerado <instância>` (grava uma CÓPIA, nunca
   sobrescreve; imprime só contagens): cada item da fila vira `falhou` recuperável na saída (o Hub reconfere e reoferece)
   e o `emEnvio` vira `incerto` (não reenvia). Guardar o original (`mv <estado> <estado>.antes-<data>`), pôr a cópia no
   lugar (0600, dono da ponte). Editar estado é da coordenação na hora (exceção 7.4).
2. `saida` ≠ 0 (inclusive depois do 1): quem entrega é a ponte que **ainda é a dona**, religada só até `contar-estado`
   mostrar `saida 0` e parada de novo. Com a fila em zero ela só envia o que o Hub oferecer de novo, como dona legítima.
3. Repetir a contagem com a ponte parada. `saida 2` (estado ilegível): não trocar o dono sem a coordenação.
- Provas: `ferramentas/whatsapp-ponte/test/dono.test.mjs` e `fila-velha-sonda.test.mjs` (N1, janela, caminho do Sonnet,
  resposta 24 h; `PONTE_MODULO=` roda os mesmos casos na cópia da instalada); `teste-contar-estado.mjs` (com o `zerar-estado`); `nexyo-financeiro/app/api/canais/ponte/dono/route.test.ts`
  e `lib/canais/ponte.test.ts` (PGlite, todas as migrações); `teste-portao.sh`, `teste-conferir-dono.mjs`,
  `teste-contar-estado.mjs`.
- O que a trava NÃO cobre: dois Chromes com a mesma sessão conectados ao mesmo tempo antes de a ponte errada levar o 403
  (segundos); o dono trocado durante o próprio envio, depois da reconferência (digitando, até 8 s, 1 item); quem tem o
  `PONTE_SEGREDO` assina qualquer host (separa pontes bem-comportadas, não autentica a máquina: 7.8).
- **Hub só na VPS:** se a VPS cair inteira e o Hub estiver só nela, trocar o dono e religar o Mac **não devolve o
  atendimento** (a ponte do Mac não tem Hub para falar). A volta sem acesso só vale com o Hub vivo em outro lugar.

### Antes
1. Decisão do dono sobre o IP de datacenter (8.3).
2. 20270301, 20270322 e 20270391 aplicadas nessa ordem (`ponte_dono` continua `null`: nada muda), a consulta de 3.0
   (`rpc_ok = t`, `gatilho = 1`) registrada, e a main publicada na VPS com as rotas novas (`/dono` com `sou_dona`).
3. VPS, sem ligar: Chromium compatível com puppeteer 24.38.0 em `/opt/nexyo-wa/chrome/`, `whatsapp-web.js@1.34.8` +
   `puppeteer@24.38.0` em `/opt/nexyo-wa/wa-webjs/`. Código: cópia da **instalada** (`~/servicos/whatsapp-ponte-hub/app/*.mjs`
   e `package.json`, sem `*.antes-*`), conferida por `shasum` (base dos patches: `ponte.mjs` sha256 começa `0af25d04`), e
   então `patch -p1 < ponte-host.patch`, `patch -p1 < ponte-fila-velha.patch` e `patch -p1 < wwebjs-pipe.patch` **só na
   cópia** (prova na cópia, antes de ligar: `PONTE_MODULO=/opt/nexyo-wa/ponte/app/ponte.mjs node --test
   fila-velha-sonda.test.mjs` 8/8). A instalada e a do repo não se
   tocam (364cc5fc e as outras branches da ponte seguem para o repo).
4. Ensaio cronometrado (Escudo B3.6) com um número de teste do dono, se ele quiser: sem isso, **não há promessa de tempo
   de volta**.
5. Ensaio do B4 na VPS (3.1). Sem ele, o B4 segue não provado e o corte P não anda.
6. **N2:** `ponte.env` por nome em `/etc/nexyo-wa/ponte.env` (regra de 1: só depois da revisão) **antes** do corte: o passo
   3 do corte e o ensaio 3.1 o leem. Sem `liberado/ponte` nada sobe.

### Corte (fora de 9–19h). Cada contagem diferente de zero = PARAR (3.0.1); o dono só muda com o Mac parado e zerado
1. Mac: 1.2 com `br.com.nexyohub.wa-ponte` (exceção **do dono**, 7.1). A partir daqui o Mac não puxa nem envia.
2. **3.0.1 no Mac** (`~/servicos/whatsapp-ponte-hub/estado.json`): parado e `fila 0, emEnvio 0, saida 0`. Se precisar
   entregar a saída (3.0.1.2), desfazer 1.2 só até a saída zerar e refazer 1.2.
3. **Só agora** o banco: `update ... set ponte_dono = 'vps', ponte_dono_em = now() where id = '<instância>' and provedor =
   'ponte';` tem de dizer **`UPDATE 1`** (0 = id errado: não seguir). Se o launchd religar o Mac por engano, ele leva 403.
4. **Provar a trava** (VPS, com o env do Antes 6, sem Chromium):
   `systemd-run --wait -p User=nexyo-wa -p EnvironmentFile=/etc/nexyo-wa/ponte.env -p EnvironmentFile=/opt/nexyo-wa/caminhos-ponte.env node /opt/nexyo-wa/conferir-dono.mjs /opt/nexyo-wa/ponte/app/assinatura.mjs --sem-host`
   tem de sair 0 ("a ponte sem host leva 403"), e o mesmo sem `--sem-host` (o `PONTE_HOST=vps` vem do
   `caminhos-ponte.env`) tem de sair 0 ("dona"). Qualquer outra saída: **desistir** = o Mac continua parado e zerado (passos
   1–2, nada rodou nele), então `ponte_dono = 'mac'` (`UPDATE 1`) e desfazer 1.2.
5. Sessão: com a ponte do Mac parada, `contar-estado` de novo (0) e `rsync -a` da `.auth` e do `estado.json` para
   `/var/lib/nexyo-wa/ponte/` (0700, `nexyo-wa`). O estado leva `origem` do Mac: na VPS, qualquer item que estivesse nele
   (não deveria: passo 2) vira falha sem reenvio. Perfil do macOS no Chromium de Linux: não provado. Sem conexão em 2 min:
   QR novo, que **o dono** escaneia.
6. VPS: `daemon-reload`; `touch /etc/nexyo-wa/liberado/ponte`; `systemctl enable --now nexyo-wa-ponte`.
7. Mensagem que chega na janela fica no WhatsApp; se a ponte nova a processa ao conectar: não medido. Conferir no Hub as
   conversas da janela. Evento que a VPS não entregar vira `incerto` no Hub (não reenvia: é o desenho do Hub).

### Pronto
`systemctl status nexyo-wa-ponte` verde; journal com a conexão e sem 403; com o Mac **em repouso**, 1 mensagem real
enviada e 1 recebida (evento em `crm_events` + linha do journal).

### Voltar (com a VPS acessível). O dono só muda DEPOIS de 3.0.1 com a VPS parada
1. VPS: `systemctl disable --now nexyo-wa-ponte; rm /etc/nexyo-wa/liberado/ponte`; prova: `systemctl is-active
   nexyo-wa-ponte` = `inactive`/`failed` (não `activating`) e `pgrep -u nexyo-wa chrome` vazio.
2. **3.0.1 na VPS** (`/var/lib/nexyo-wa/ponte/estado.json`): `fila 0, emEnvio 0, saida 0`. Fila ou emEnvio: `zerar-estado`
   na cópia. Saída pendente: a VPS ainda é a dona e é ela que entrega (religar só até a saída zerar, com a fila já em zero,
   e parar de novo como no passo 1). Nada da fila da VPS vai ao Mac: a instalada a enviaria.
3. Trazer o estado da VPS (já zerado) ao Mac **guardando o do Mac ao lado**: `mv estado.json estado.json.mac-<data>` e
   `scp` do da VPS (0600). É o que impede o Mac de reenviar o que a VPS já mandou (`enviados`; teste "VOLTA trazendo o
   estado.json da VPS").
4. Mac ainda parado (1.2 em vigor): prova `launchctl print gui/$(id -u)/br.com.nexyohub.wa-ponte` sem `pid`, e
   `contar-estado` do estado que ficou no Mac = `fila 0, emEnvio 0, saida 0`.
5. **Só agora** o banco: `ponte_dono = 'mac'` (`UPDATE 1`). A VPS, se reaparecer, leva 403 e o portão não a sobe.
6. Mac: desfazer 1.2. Se a VPS usou a **cópia** da sessão, a do Mac é a mesma sessão (as chaves podem ter andado: se não
   conectar, QR do dono). Se usou **QR novo**, a do Mac é outro aparelho e deve voltar sem QR. Nenhum dos dois provado.
7. Pronto da volta: `launchctl print …wa-ponte` running, log com conexão, 1 entrada e 1 saída reais com evento no Hub.

### Voltar com a VPS INACESSÍVEL (Escudo B3.4)
0. Só vale com o Hub vivo fora da VPS (3.0, "Hub só na VPS").
1. Mac ainda parado: prova `launchctl print …wa-ponte` sem `pid`; **3.0.1 no estado do Mac** (garantido 0 se o corte foi
   seguido e a ponte do Mac não rodou depois). Fila/emEnvio ≠ 0: `zerar-estado` na cópia. Saída ≠ 0 com a VPS
   inacessível: não há ponte dona viva para entregá-la; com a coordenação, ou ela é entregue pelo Mac depois do passo 2
   (só eventos, sem envio: a fila já está em zero), ou se guarda o original e se zera a saída (o Hub marca `incerto` o que
   ficou retirado há mais de 10 min e não reenvia; mensagem recebida que estava nela não chega ao Hub).
2. **Só agora** o banco: `ponte_dono = 'mac'` (`UPDATE 1`). A VPS, viva ou religada, leva 403 em tudo, encerra a ponte e
   o portão não a deixa subir de novo (saída 1, sem repetir).
3. Mac: desfazer 1.2.
4. Quando a VPS voltar a ser acessível, **antes de qualquer outra coisa nela**: `systemctl disable --now nexyo-wa-ponte;
   rm /etc/nexyo-wa/liberado/ponte; mv /var/lib/nexyo-wa/ponte/estado.json /var/lib/nexyo-wa/ponte/estado.json.velho-<data>`
   (o estado dela é velho: num corte novo vem o do Mac, passo 5 do corte). Prova: `pgrep -u nexyo-wa chrome` vazio.

### 3.1 Ensaio do B4 na VPS (roteiro; nenhum bot roda; executor da coordenação, fora de 9–19h)
Unidade de ensaio gerada da REAL (`bash gerar-ensaio-b4.sh > nexyo-wa-ponte-ensaio.service`; `teste-ensaio-b4.sh` prova que
só mudam Description, `ExecStart=/bin/sleep infinity` e um `EnvironmentFile=-/etc/nexyo-wa/ensaio-b4.env` por último, que só
troca `HUB_URL`). Mesmo usuário, `EnvironmentFile`, `IPAddressDeny`, sandbox, `ExecCondition`, `Restart`, `StartLimit`.
`sleep infinity` em vez de `/bin/true` (com `Restart=always`, o `true` reiniciava a cada sucesso e sujava o `NRestarts`).
A real fica sem `enable` durante o ensaio (`systemctl is-enabled nexyo-wa-ponte` ≠ enabled); `liberado/ponte` existe só na
janela do ensaio e sai no fim. Medir e registrar (só estado da unidade e journal da unidade de ensaio):
1. `systemd --version` (a semântica de `ExecCondition` é de 243+).
2. **Hub de verdade, dono nulo** (sem `ensaio-b4.env`): `systemctl start nexyo-wa-ponte-ensaio`; esperado: o journal diz
   "não é a dona (200 sem dono…)" (isso prova DNS e 443 até o Hub **de dentro** do `IPAddressDeny`), `ActiveState=inactive`,
   `Result=exec-condition` (confirmar o texto; não presumir "condition failed"), `NRestarts=0` depois de 2 min.
3. **Porta fechada** (`ensaio-b4.env`: `HUB_URL=https://<host do Hub>:1`): start; esperado: `NRestarts` sobe ~1 a cada
   ~4 min, cada `activating` < 330 s (`TimeoutStartSec`), e **depois de 15 min** nenhum `start-limit-hit`.
4. **Servidor que não responde** (IP sem rota, ex. `https://10.255.255.1`): igual ao 3 (timeout do fetch = não sei).
5. **Hub de volta** (apagar o `ensaio-b4.env` durante o 3): na rodada seguinte o portão responde e a unidade fica parada
   por "não é a dona" (dono nulo). Com o dono = `vps` num ensaio do corte, ela subiria (`active`) sozinha.
6. `systemctl stop nexyo-wa-ponte-ensaio` durante `activating`: a repetição para (`ActiveState=inactive`, `NRestarts` não
   sobe mais em 10 min). "≠ active" não prova parada: `activating` também é ≠ active.
7. 403 (só se a coordenação puser `ponte_dono = 'mac'` num ensaio, com o Mac dono de fato): igual ao 2, sem repetir.
8. Reinício da máquina: com a unidade de ensaio sem `enable`, nada sobe; registrar `systemctl status` depois do boot.
   Com `enable` (só no corte), o portão roda no boot e vale o 2/3.
9. Fim: `rm /etc/nexyo-wa/liberado/ponte /etc/nexyo-wa/ensaio-b4.env /etc/systemd/system/nexyo-wa-ponte-ensaio.service`;
   `daemon-reload`. Provado fora do systemd (Mac): `teste-portao.sh` (403/dono nulo → 1; 5xx, 401, Hub fora e exceção do
   Node → 255), `teste-conferir-dono.mjs`, `teste-ensaio-b4.sh`. O `process.exit(0)` da ponte no 403 → Restart → portão →
   saída 1 não é coberto pelo `sleep infinity`: fica para o Pronto do corte.

## 4. Corte G — daemon dos agentes

### Antes
1. **Login do Claude na VPS é do dono**, como `nexyo-agentes` (`/var/lib/nexyo-agentes/.claude`). Hoje não há `claude` na
   VPS. Conferir que o login é de **assinatura**, não de conta Console (API paga): o portão não vê isso (Escudo N4);
   ele recusa `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL`, `CLAUDE_CODE_USE_BEDROCK/VERTEX`,
   `AWS_BEARER_TOKEN_BEDROCK` e `settings.json` com `apiKeyHelper` ou essas variáveis. O daemon já passa ao `claude` uma
   lista fechada de variáveis (`agentes/lib.mjs:163-171`).
2. Código do commit da main em `/opt/nexyo-agentes/app/` + `npm ci` em `agentes/`. A captura da prancheta usa caminho do
   Mac (`agentes/producao-sites/referencias/capturar.mjs:28`); a transcrição de áudio precisa de python3 + faster-whisper
   (`agentes/daemon.mjs:243`); `sem-site` precisa da chave do ScrapeCreators, que não vai à VPS. Sem esses três, esses
   trabalhos falham na VPS: decidir antes.
3. `agentes.env` por nome (1.1); cases de `HUB_PROVAS` copiados para `/var/lib/nexyo-agentes/provas.json`.

### Corte, pronto e volta
Fora de 9–19h e sem pedido `em_andamento` na fila. Mac: 1.2 com `br.com.nexyohub.agentes` (7.2). VPS: liberado +
`enable --now nexyo-wa-agentes`. Pronto: um pedido da fila feito pela VPS com o Mac em repouso. Voltar: `disable --now` +
`rm` do liberado na VPS; desfazer 1.2 no Mac. Não há trava entre máquinas para o daemon: dois daemons pegam pedidos
diferentes da fila (a reserva é no banco), então o risco é gasto em dobro, não envio em dobro (lido, não medido).

## 5. O que fica no Mac
Toby (`com.toby.servidor`), o Instagram pelo macworkspace e a pilha do DNA (fora da W1, ligada).

## 6. Rede, disco e vizinhos na VPS (Escudo N8)
- Ponte e agentes: `IPAddressDeny=localhost link-local multicast` (só o DNS 127.0.0.53). Para a ponte isso exige o
  `wwebjs-pipe.patch` (DevTools por pipe). **Não provado em Linux**: se o Chromium não abrir, o corte P para; não liberar
  localhost sem nova revisão.
- O Chromium da ponte roda com `--no-sandbox` (`wwebjs.mjs:33` da instalada) e abre conteúdo de terceiros. Atenuantes:
  usuário próprio, `ProtectSystem=strict`, `/opt` e `/srv` vazios, `ProtectHome`, env dos vizinhos inacessíveis. Risco
  que fica: tirar o `--no-sandbox` depende de user namespace na VPS (não medido).
- Locks em `RuntimeDirectory` próprio (não mais `/run/lock` inteiro gravável). `InaccessiblePaths` inclui `/etc/caddy`,
  `/var/lib/caddy`, os env do Reluz, `/etc/ssh`, `/var/log`, `/root`, `/srv/orca` e os env das outras unidades do W1.
  O resto do disco depende de permissão de arquivo (não medida).
- Disco: `/` é `/dev/vda1` (lsblk: `vda disk`), então `IO*Max=/dev/vda` aponta o disco certo (efeito não medido).

## 7. Exceções a decidir (nenhum bot faz)
1. `launchctl disable`+`bootout` da `br.com.nexyohub.wa-ponte`: **dono**, por janela (CLAUDE.md regra 4).
2. O mesmo para `whatsapp-abertura` e `agentes`: coordenação.
3. Instalar/ligar na VPS e publicar a main com as rotas novas: quem executa.
4. Aplicar a 20270301, a 20270322 e a 20270391, trocar `ponte_dono` no banco e editar estado (`zerar-estado`, 3.0.1):
   coordenação (token do dono).
5. Copiar env e sessão: só depois da nova revisão do Escudo Hub (sem troca da chave: decisão do dono 27/11, item 160).
6. Login do Claude e QR: dono.
7. Chromium na VPS dividida; timer de 2 min (N7); aposentar ou levar o agendador (2.0); IP (8.3).
8. **Segredo compartilhado** (`PONTE_SEGREDO` igual nas duas máquinas): quem o tem puxa a fila, forja eventos e assina
   qualquer host (replay de 300 s, sem nonce). Aceitável para o corte P só como exclusão mútua entre máquinas do dono, e
   **só com aceite escrito do dono**. Segredo por host, rotação e nonce são chave nova: decisão do dono. Não gerado aqui.

## 8. Medições

### 8.1 VPS reluz-vps (27/11 21:03, só leitura)
RAM 7939 MB, **5555 MB disponíveis**, swap 4 GB livre; `/` 38 G, **13 G livres** (68%; era 14 G às 19:45); carga 0,08.
Já em uso: Hub 1,05 GB (teto 2 GB), Orca/W2 ~560 MB em 3 processos (sem bot rodando na hora), reluz-midia 124 MB,
reluz-worker 91 MB, caddy 62 MB, repica e vicecut ~45 MB cada.
Conta (Escudo N8, com o W2): tetos do W1 = ponte 1,2 GB + agentes 1,5 GB + agendador 128 MB = **2,8 GB**. Sobra
5,5 − 2,8 = 2,7 GB para o Hub crescer até o teto (+0,95 GB) e para os bots do W2 (cada `claude` ~0,3–0,5 GB: não medido
na VPS) ⇒ com 2–3 bots do W2 ativos sobram ~0,5–1 GB. **Apertado.** Recomendo o corte G esperar (o daemon fica no Mac):
sem ele, o W1 soma 1,33 GB de teto e sobram ~2 GB.

### 8.2 Mac (27/11 19:45, RSS da árvore e disco)
ponte do Hub + Chrome 284 MB (11 proc.), `wa-webjs-teste` 424 MB (`.auth` 335 MB); daemon 40 MB; wa-akg 35 MB e 1,3 GB;
ponte DNA 25 MB; túnel 17 MB; Postgres 12 MB e 201 MB; Toby 9 MB; agendador só no disparo.

### 8.3 IP de datacenter
Medido: saída da VPS AS274564 Halver LTDA, sem IPv6 global, sem DNS reverso (Pena Hub); `web.whatsapp.com` 200 da VPS. Não
testado com o número. Decisão do dono: (a) agendador já ou aposentar; (b) ponte à VPS com sessão copiada numa janela de
sábado e Mac de prontidão, ou fica no Mac sem dormir; proxy residencial é gasto (OK do dono); (c) daemon fica no Mac.

### 8.4 Tempo de volta
**Não medido** (launchctl proibido a bot; sem ensaio). Partes: trocar o dono no banco (segundos), parar a VPS, trazer o
estado (KB), `enable`+`bootstrap` no Mac, conexão do WhatsApp Web (com sessão válida: não medido; com QR: depende do dono).
