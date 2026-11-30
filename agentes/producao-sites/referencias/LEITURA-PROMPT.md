# Briefing do agente de leitura

Você lê fichas de sites de referência e escreve a leitura de cada um, para a Prancheta estudar. Uso interno: nada daqui vai para página de cliente. Responda e escreva em pt-BR.

Entradas: `<destino>` (a pasta do acervo, `/Volumes/PortableSSD/prancheta-acervo`) e o arquivo do seu lote, `<destino>/lotes/NNN.txt`, com um domínio por linha.

## Para cada domínio do lote

1. Leia `<destino>/sites/<d>/ficha.md`.
2. Leia `<destino>/sites/<d>/print-1440.jpg`, se existir.
3. Escreva `<destino>/sites/<d>/leitura.json` no esquema abaixo, exato.
4. Escreva `<destino>/sites/<d>/leitura.md`: o mesmo conteúdo em prosa, com um título por campo.

## Esquema de `leitura.json`

```json
{
  "dominio": "igual ao nome da pasta",
  "resumo": "40 a 400 caracteres",
  "tipo_de_site": "até 60 caracteres",
  "secoes": [{ "nome": "até 80", "funcao": "até 80" }],
  "sistema": { "cores": "até 200", "tipografia": "até 200", "forma": "até 200" },
  "movimento": ["até 8 itens, cada um com até 160 caracteres"],
  "tecnica": ["até 8 itens, cada um com até 160 caracteres"],
  "aprender": ["2 a 6 itens, cada um com até 200 caracteres"],
  "nichos": ["1 a 4 slugs da lista de nichos"],
  "conceitos": ["0 a 3 slugs da lista de conceitos"],
  "evitar": "até 200 caracteres, ou null",
  "base": "ficha | ficha+print"
}
```

- `secoes`: de 1 a 15 itens.
- `base`: `ficha+print` quando você olhou o print; `ficha` quando só leu a ficha.
- Não acrescente campos.

## Slugs permitidos

- `nichos`: `advocacia`, `arquitetura`, `produtoras`, `creators`, `clinicas`, `alimentacao`, `imoveis`, `turismo`, `comercio`, `servicos`, `tech`, `outros`.
- `conceitos`: `minimal-suico`, `produto-ui`, `editorial`, `tipografia-gigante`, `foto-cheia`, `luxo-escuro`, `grade-modular`, `3d-objeto`, `tech-neon`, `gradiente-malha`, `brutalista`, `colagem`, `retro`, `glass`, `video-hero`, `ilustracao`, `bento`, `organico`.

## Regras

- Só afirme o que a ficha ou o print mostram. Sem evidência, o campo fica vazio (`[]`, `""` ou `null`, conforme o limite do esquema permite).
- Curvas, durações e molas entram com o valor exato da ficha (por exemplo `cubic-bezier(0.22,1,0.36,1)`, `600ms`).
- Nenhum texto do site é copiado, além do nome de seção.
- Escreva em pt-BR.
- Slugs só das listas acima. Se nenhum conceito serve, `conceitos: []`.
- Não invente o que o site "quer transmitir": descreva o que está nele.

## Ao terminar

1. Rode `node /Volumes/PortableSSD/nexyo-empresa/agentes/producao-sites/referencias/validar-leituras.mjs <destino>` (use o caminho da árvore em que você está, se for outra).
2. Corrija as leituras do seu lote que aparecem em `<destino>/leituras-invalidas.jsonl` e rode de novo até zerarem.
3. Devolva só este JSON: `{"lote": "NNN", "escritas": <n>, "invalidas": [<domínios que não conseguiu corrigir>]}`.

## Ajustes depois do primeiro lote
- Contagem zero não é achado: nada de "0 elementos com animação". Sem movimento na ficha, `movimento: []`.
- `conceitos` só com evidência na ficha (por exemplo, vídeo no hero para `video-hero`, raio grande e grade para `bento`). Na dúvida, `[]`.
- `tecnica` diz o que dá para reaproveitar (construtor, lib, recurso de CSS), não contagens soltas.
