# Progresso de cada lead no /crm/piloto (spec curto, 24/11)

Pedido do dono (24/11): "quero ver no hub o progresso de cada lead". Amplia a tela que já existe
(`components/crm/piloto/PilotoAoVivo.tsx` + `CartaoDoLead.tsx`, modelo `lib/piloto/ao-vivo.ts`, RPC `hub_piloto_ao_vivo`).
Mesmo DS, sem tela nova.

## O que muda

1. **Andamento por peça e por canal** (`LeadNoPiloto.andamento: ItemDoAndamento[]`), mostrado na linha do lead, logo abaixo da
   cadeia de 9 etapas, e no card aberto. A cadeia de 9 continua igual: funil, filtros, links `?etapa=` e o resumo do Hoje
   não mudam. Os passos novos são o detalhe de três etapas que já existem: site, revisão e envio.
   - **Site pela Prancheta**: na fila da Prancheta (pedido `pendente`), Prancheta trabalhando (`em_andamento`), pronto,
     para revisar à mão (`revisar_humano`, com o motivo), dispensado (lead sem site a propor), falhou.
   - **Demo**: gerando, pronta, falhou, dispensada (`aguardando`).
   - **Revisão**: aprovada, ou reprovada com o 1º motivo da revisora em palavras simples (ex.: "a mensagem cita preço").
   - **Envio por canal**: WhatsApp (enviado → entregue → lido → respondeu, entregue/lido vindos de `mensagens.estado` da
     conversa do lead, normalizados de `delivered/DELIVERY_ACK/read/READ`). E-mail: enviado/respondeu, mais entregue/lido
     quando houver notícia em `mensagens.estado`. Se não houver notícia, a tela diz "sem aviso de entrega"; nunca inventa
     um "entregue". Instagram e LinkedIn: "aguardando envio assistido" (`aguardando_manual`) ou enviado.
     Canal sem contato não aparece.
   Cada item tem `{chave, rotulo, estado, frase, tom}`. Tom `ok` quando concluído, `aviso` quando espera, `erro` quando
   falhou ou foi reprovado, `neutro` quando dispensado.
2. **Por que parou e o que destrava** (`LeadNoPiloto.destrava: string | null`): uma linha, para todo lead `parado`, numa
   ordem fixa. Vence a primeira regra que bate:
   1. piloto pausado, com o título da pausa (`frasesDaPausa` de `lib/piloto/painel.ts`) e o `conferir`;
   2. piloto desligado, que só o dono liga;
   3. teto da revisora, que volta sozinho amanhã;
   4. revisora indisponível;
   5. site bloqueia leitura (robots.txt), que vai para a fila do dono;
   6. Prancheta parada (pedido pendente há mais de 30 min): ligar o daemon da Prancheta no Mac;
   7. `revisar_humano`: refazer o site no quadro de pacotes;
   8. revisão reprovada, com o motivo e o caminho real do ciclo (ler `julgar` em `lib/piloto/ciclo.ts`);
   9. sem WhatsApp ou número inválido;
   10. envio assistido esperando o dono;
   11. falhou, com tentativa automática;
   12. emperrado: conferir o cron do piloto;
   13. qualquer outro caso: o motivo e "abrir o lead".
   O texto de cada regra é uma frase que se lê sozinha. Lead andando, na fila ou concluído não recebe destrava.
3. **Aviso de pausa no topo**: com o piloto pausado, uma faixa acima dos cards com o título, a explicação e o que fazer
   para destravar (`frasesDaPausa`). Usa `role="status"`, no tom de aviso do DS.
4. **Privacidade**: a lista nunca mostra telefone, e-mail ou preço. Um teste confere o modelo e o HTML renderizado da lista
   contra os padrões de telefone, de e-mail e de `R$`.

## Banco

A migração nova `20261232_hub_piloto_ao_vivo_progresso.sql` faz um `create or replace` de `hub_piloto_ao_vivo` com a mesma
assinatura. Ela só acrescenta campos, sem mudar nenhum dos que já existem:
- `prancheta`: estado do pedido vivo no fio `prancheta:<pacote>` (`pendente`, `em_andamento` ou null), com o `criado_em`;
- `site_erro`: `etapas.site.erro`, com no máximo 160 caracteres;
- `revisao_motivo`: o primeiro de `hub_piloto_revisoes.motivos`;
- `canais`: um array por canal, com `canal`, `tipo`, `estado`, `enviado_em`, `entrega` (`entregue`, `lido` ou null) e
  `respondeu`, este por canal da conversa.

Nada de telefone nem de e-mail sai da RPC. Depois da migração, rodar `node scripts/gerar-migracoes.mjs`. A aplicação em
produção fica com o coordenador.

## Fora do escopo

- Gravar o aviso de entrega do Baileys ou do e-mail onde ele ainda não chega. Hoje a tela só mostra o que já está no banco.
- Mudar a cadeia de 9, o ciclo, a ponte e o envio.

## Pronto quando

- Os testes de modelo (`ao-vivo.test.ts`) cobrem cada estado do andamento, cada regra do destrava e a privacidade.
- O teste de banco (`ao-vivo.banco.test.ts`, PGlite) cobre os campos novos da RPC.
- `?demo=1` mostra todos os estados.
- `npm run gates` passa verde.
- Revisão feita por um modelo diferente do autor.
- Prints em JPG a 1440 de largura, recortados.
