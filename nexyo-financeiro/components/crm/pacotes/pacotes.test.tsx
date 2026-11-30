import { caminhoDoRefazer } from "@/lib/pacotes/refazer";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MAX_TENTATIVAS } from "@/lib/pacotes/orquestrador";
import type { PacoteNoQuadro } from "@/lib/quadro-pacotes/leitura";
import { CartaoPacote } from "./CartaoPacote";
import { FiltrosPacote } from "./FiltrosPacote";
import { dataCurta, haQuanto, ordemDaGrade, resumoDoQuadro } from "./quadro";
import { AGORA_DEMO, demoPacotes } from "./demo";
import {
  COLUNAS, GUARDA_DO_ENVIO_MS, INTERVALO_DO_POLLING_MS, PARADO_APOS_MS, SEM_FILTROS, TENTATIVAS, paradaDoPacote, colunaDe, devePolling, erroLegivel, esperasDoPacote, falhasDoPacote,
  filtrar, filtrosDaUrl, hrefDosFiltros, leituraDaPeca, linkDaPeca, montarQuadro, motivoLegivel, mover, opcoesDosFiltros, proximoPronto, resumoDasPecas,
} from "./quadro";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }) }));
vi.mock("@/app/crm/pacotes/actions", () => ({ marcarPacoteEnviado: async () => ({ ok: true }), refazerPeca: async () => ({ ok: true }), revisaoDoPacote: async () => ({ ok: false, erro: "" }), publicarRelatorioDoPacote: async () => ({ ok: false, erro: "" }), linkDoWhatsapp: async () => ({ ok: false, erro: "" }), riscosDoPacote: async () => ({ ok: true, riscos: [] }) }));

const dir = resolve(__dirname);
const raiz = resolve(dir, "../../..");
const ler = (caminho: string) => readFileSync(resolve(raiz, caminho), "utf8");
const fontes = [
  ...readdirSync(dir).filter((n) => /\.(tsx|ts)$/.test(n) && !/\.test\./.test(n)).map((n) => [n, readFileSync(resolve(dir, n), "utf8")] as const),
  ["pacotes.css", ler("app/ui/areas/pacotes.css")] as const,
  ["page.tsx", ler("app/crm/pacotes/page.tsx")] as const,
  ["loading.tsx", ler("app/crm/pacotes/loading.tsx")] as const,
  ["actions.ts", ler("app/crm/pacotes/actions.ts")] as const,
];
const fonte = (nome: string) => fontes.find(([n]) => n === nome)![1];
const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const nada = () => {};

const todos = demoPacotes("cheio");
const AGORA = Date.parse(AGORA_DEMO);
const haMin = (n: number) => new Date(AGORA - n * 60_000).toISOString();
const um = (status: PacoteNoQuadro["status"], i = 0) => todos.filter((p) => p.status === status)[i];
const cartao = (p: PacoteNoQuadro, extra: Partial<Parameters<typeof CartaoPacote>[0]> = {}) =>
  html(<ul><CartaoPacote pacote={p} podeRefazer aoFocar={nada} aoRevisar={nada} aoRefazer={nada} {...extra} /></ul>);

describe("o quadro: três colunas, falhou é filtro", () => {
  it("as colunas são Gerando, Pronto para enviar e Enviado, nesta ordem, com o vazio de cada uma", () => {
    expect(COLUNAS.map((c) => c.titulo)).toEqual(["Gerando", "Pronto para enviar", "Enviado"]);
    expect(COLUNAS[1].vazio).toBe("Nada esperando envio.");
  });

  it("pacote que falhou fica em Gerando, e o filtro Falhou mostra só ele", () => {
    expect(colunaDe("falhou")).toBe("gerando");
    const q = montarQuadro(todos, SEM_FILTROS);
    expect(q.colunas.map((c) => c.itens.length)).toEqual([4, 3, 2]);
    expect(q.falharam).toBe(1);
    const soFalha = montarQuadro(todos, { ...SEM_FILTROS, falhou: true });
    expect(soFalha.colunas.map((c) => c.itens.length)).toEqual([1, 0, 0]);
    expect(soFalha.filtrado).toBe(true);
    expect(soFalha.total).toBe(todos.length);
  });

  it("em Pronto, quem espera há mais tempo vem primeiro, e é por aí que Revisar o próximo começa", () => {
    const q = montarQuadro(todos, SEM_FILTROS);
    const esperas = q.colunas[1].itens.map((p) => p.atualizado_em);
    expect([...esperas].sort()).toEqual(esperas);
    expect(q.prontos).toEqual(q.colunas[1].itens.map((p) => p.id));
    expect(proximoPronto(q.prontos, null)).toBe(q.prontos[0]);
    expect(proximoPronto(q.prontos, q.prontos[0])).toBe(q.prontos[1]);
    expect(proximoPronto(q.prontos, q.prontos[2])).toBeNull();
  });

  it("consulta de novo só enquanto há pacote gerando, a cada 2 s", () => {
    expect(INTERVALO_DO_POLLING_MS).toBe(2000);
    expect(devePolling(todos, AGORA)).toBe(true);
    expect(devePolling(todos.filter((p) => p.status !== "gerando"), AGORA)).toBe(false);
    expect(devePolling([], AGORA)).toBe(false);
    const tela = fonte("QuadroPacotes.tsx");
    expect(tela).toMatch(/visibilityState === "visible"\) router\.refresh\(\)/);
    expect(tela).toMatch(/const aoVivo = !demo && devePolling\(pacotes, agora\)/);
  });

  it("pacote parado em gerando há mais de 10 minutos não é mais consultado: a espera acabou, o que resta é gerar de novo", () => {
    expect(PARADO_APOS_MS).toBe(10 * 60_000);
    expect(ler("supabase/migrations/20261126_hub_pacotes.sql")).toMatch(/v\.atualizado_em >= now\(\) - interval '10 minutes'/);
    const gerando = um("gerando");
    const recente = { ...gerando, atualizado_em: haMin(9) };
    const parado = { ...gerando, atualizado_em: haMin(11) };
    expect(paradaDoPacote(recente, AGORA)).toBeNull();
    expect(paradaDoPacote(parado, AGORA)).toEqual({ etapa: "demo", frase: "Nada avança há mais de 10 minutos." });
    expect(devePolling([recente], AGORA)).toBe(true);
    expect(devePolling([parado], AGORA)).toBe(false);
    expect(devePolling([parado, recente], AGORA)).toBe(true);
    // sem relógio (0) ninguém é dado como parado: o quadro segue consultando, como antes
    expect(paradaDoPacote(parado, 0)).toBeNull();
    expect(paradaDoPacote({ ...parado, atualizado_em: "data torta" }, AGORA)).toBeNull();
  });

  it("pacote que falhou fora das peças (o banco caiu no meio) também é parado: a peça inacabada é a que se gera de novo", () => {
    const base = um("gerando");
    const caiu = { ...base, status: "falhou" as const, erros: ["orquestrador: tempo esgotado ao gravar"], atualizado_em: haMin(1) };
    expect(paradaDoPacote(caiu, AGORA)).toEqual({ etapa: "demo", frase: "Tempo esgotado ao gravar" });
    // com peça que falhou, quem fala é a falha da peça; pronto e enviado nunca são parados
    expect(paradaDoPacote(um("falhou"), AGORA)).toBeNull();
    expect(paradaDoPacote({ ...um("pronto"), atualizado_em: haMin(600) }, AGORA)).toBeNull();
    expect(paradaDoPacote({ ...um("enviado"), atualizado_em: haMin(600) }, AGORA)).toBeNull();
  });

  it("pacote de lead com a triagem desfeita fica marcado em Pronto e sai da fila de revisão", () => {
    const [a, b, c] = todos.filter((p) => p.status === "pronto");
    const q = montarQuadro([a, { ...b, triagemDesfeita: true }, c], SEM_FILTROS);
    expect(q.colunas[1].itens).toHaveLength(3);
    expect(q.prontos).toHaveLength(2);
    expect(q.prontos).not.toContain(b.id);
  });
});

describe("filtros na URL", () => {
  it("lê nicho, perfil, tipo e falhou; tipo fora da lista é ignorado", () => {
    expect(filtrosDaUrl({ nicho: "servicos", perfil: "empresa_local", tipo: "agente", falhou: "1" })).toEqual({ nicho: "servicos", perfil: "empresa_local", tipo: "agente", falhou: true });
    expect(filtrosDaUrl({ tipo: "qualquer-coisa", falhou: "sim", nicho: ["a", "b"] })).toEqual(SEM_FILTROS);
    expect(filtrosDaUrl(undefined)).toEqual(SEM_FILTROS);
  });

  it("o endereço volta igual, e sem filtro é a rota limpa", () => {
    const f = { nicho: "servicos", perfil: null, tipo: "site_falha" as const, falhou: true };
    expect(hrefDosFiltros(f)).toBe("/crm/pacotes?nicho=servicos&tipo=site_falha&falhou=1");
    expect(filtrosDaUrl(Object.fromEntries(new URL(hrefDosFiltros(f), "https://x.test").searchParams))).toEqual(f);
    expect(hrefDosFiltros(SEM_FILTROS)).toBe("/crm/pacotes");
  });

  it("filtra por nicho, perfil e tipo de necessidade", () => {
    expect(filtrar(todos, { ...SEM_FILTROS, nicho: "servicos" }).map((p) => p.lead.nome)).toEqual(["Marmoraria Exemplo", "Oficina Exemplo Motor"]);
    expect(filtrar(todos, { ...SEM_FILTROS, perfil: "infoprodutor_medio" })).toHaveLength(1);
    expect(filtrar(todos, { ...SEM_FILTROS, tipo: "sistema" }).every((p) => p.necessidades.includes("sistema"))).toBe(true);
  });

  it("as opções saem do que existe no quadro, com rótulo de gente", () => {
    const o = opcoesDosFiltros(todos);
    expect(o.nichos.find((n) => n.valor === "servicos")?.rotulo).toBe("Serviços com agenda");
    expect(o.perfis.map((p) => p.rotulo)).toEqual(["Empresa local", "Infoprodutor médio"]);
    expect(o.tipos.map((t) => t.rotulo)).toEqual(["Site com falha", "Plataforma", "Sistema", "Agente"]);
    expect(opcoesDosFiltros([]).nichos).toEqual([]);
  });

  it("a barra mostra os chips de status, os três seletores, Grade e Lista, e o Limpar só com filtro ligado", () => {
    const o = opcoesDosFiltros(todos);
    const barra = (filtros: typeof SEM_FILTROS, chip: "todos" | "falhou" = "todos") =>
      html(<FiltrosPacote filtros={filtros} opcoes={o} chip={chip} vista="grade" aoMudarChip={nada} aoMudarVista={nada} aoMudar={nada} />);
    const sem = barra(SEM_FILTROS);
    for (const rotulo of ["Nicho", "Perfil", "Tipo de necessidade"]) expect(sem).toContain(`>${rotulo}</span>`);
    for (const chip of ["Todos", "Gerando", "Pronto", "Falhou", "Enviado", "Grade", "Lista"]) expect(sem).toMatch(new RegExp(`<button[^>]*class="v27-chip"[^>]*>${chip}</button>`));
    expect(sem).not.toContain("Limpar filtros");
    expect(sem.match(/data-busca-da-tela/g)).toHaveLength(1);
    const com = barra({ ...SEM_FILTROS, falhou: true, nicho: "sumiu" }, "falhou");
    expect(com).toContain("Limpar filtros");
    expect(com).toMatch(/aria-pressed="true"[^>]*>Falhou</);
    expect(com).toMatch(/<option value="sumiu" selected="">sumiu<\/option>/);
  });
});

describe("as peças: palavra e ícone, nunca só cor", () => {
  it("cada estado tem a sua palavra", () => {
    expect(leituraDaPeca({ status: "pendente", tentativas: 0 }).palavra).toBe("na fila");
    // só relatório (dono, 25/11): a peça guardada não é "na fila" (ninguém vai gerar) nem "pronto" (não sai)
    expect(leituraDaPeca({ status: "retido", tentativas: 0, motivo: "guardado para depois da resposta" })).toEqual({ palavra: "guardado", tom: "espera", detalhe: "guardado para depois da resposta" });
    expect(leituraDaPeca({ status: "gerando", tentativas: 1 })).toMatchObject({ palavra: "escrevendo", detalhe: null });
    expect(leituraDaPeca({ status: "gerando", tentativas: 2 }).detalhe).toBe("Tentativa 2 de 3");
    expect(leituraDaPeca({ status: "pronto", tentativas: 1 }).palavra).toBe("pronto");
    expect(leituraDaPeca({ status: "falhou", tentativas: 3, erro: "x" }).palavra).toBe("falhou");
    expect(leituraDaPeca({ status: "aguardando", tentativas: 0 }).palavra).toBe("aguardando");
    expect(leituraDaPeca(undefined).palavra).toBe("na fila");
  });

  it("o laço automático (20270125): refazendo anda com o ciclo; pulado por falta de material é dito, sem virar falha", () => {
    expect(leituraDaPeca({ status: "refazendo", tentativas: 0, ciclo: 3, motivo: "reprovado nas 3 tentativas: travas" })).toEqual({ palavra: "refazendo", tom: "andando", detalhe: "Ciclo 3: reprovado nas 3 tentativas: travas" });
    expect(leituraDaPeca({ status: "pulado", tentativas: 0, classe: "sem_material", erro: "material insuficiente para página completa" })).toEqual({ palavra: "pulado", tom: "espera", detalhe: "Sem material público para uma página completa." });
  });

  it("os espelhos do orquestrador não divergem, e a espera pela tela de Propostas saiu do quadro", () => {
    expect(TENTATIVAS).toBe(MAX_TENTATIVAS);
    for (const [nome, texto] of fontes) expect(texto, nome).not.toMatch(/chega com a tela de Propostas|hub-propostas/);
    for (const p of todos) expect(esperasDoPacote(p).map((e) => e.rotulos).join(" "), p.lead.nome).not.toMatch(/Relatório|Proposta/);
    expect(motivoLegivel("o lead não tem texto próprio para o site")).toBe("o lead não tem texto próprio para o site");
    expect(motivoLegivel(undefined)).toMatch(/ainda não há/);
  });

  it("o erro sai em frase, sem prefixo de classe, sem virar parágrafo, e o silêncio também é dito", () => {
    expect(erroLegivel("pacote: nenhuma peça gerada")).toBe("Nenhuma peça gerada");
    expect(erroLegivel("TypeError: x is undefined")).toBe("X is undefined");
    expect(erroLegivel("")).toBe("A geração parou sem dizer o motivo.");
    expect(erroLegivel("a".repeat(400)).length).toBeLessThanOrEqual(160);
  });

  it("progresso real, sem porcentagem", () => {
    expect(resumoDasPecas(um("pronto").etapas)).toBe("4 de 4 prontos");
    expect(resumoDasPecas(um("gerando", 1).etapas)).toBe("3 de 4 prontos");
    const fila = { status: "pendente", tentativas: 0 } as const;
    expect(resumoDasPecas({ relatorio: { status: "pronto", tentativas: 1 }, proposta: fila, demo: fila, site: fila })).toBe("1 de 4 pronto");
    for (const p of todos) expect(cartao(p), p.lead.nome).not.toMatch(/\d\s*%/);
  });

  it("relatório e proposta abrem a peça INTERNA (rascunho no dash), na mesma aba, e só quando existem", () => {
    const p = um("pronto");
    expect(p.relatorio_id && p.proposta_id).toBeTruthy();
    expect(linkDaPeca(p, "relatorio")).toBe(`/crm/leads/${p.lead_id}/relatorio`);
    expect(linkDaPeca(p, "proposta")).toBe(`/crm/propostas/${p.proposta_id}`);
    // internas não dependem de o pacote estar pronto: o rascunho já existe quando a peça fica pronta
    const gerando = um("gerando", 1);
    expect(linkDaPeca(gerando, "proposta")).toBe(`/crm/propostas/${gerando.proposta_id}`);
    expect(linkDaPeca({ ...p, proposta_id: null }, "proposta")).toBeNull();
    expect(linkDaPeca({ ...p, relatorio_id: null }, "relatorio")).toBeNull();
    expect(linkDaPeca({ ...p, etapas: { ...p.etapas, proposta: { status: "falhou", tentativas: 3 } } }, "proposta")).toBeNull();
    expect(linkDaPeca({ ...p, proposta_id: "../../p/x" }, "proposta")).toBeNull();
    const out = cartao(p);
    expect(out).toMatch(new RegExp(`<a href="/crm/propostas/${p.proposta_id}" aria-label="Proposta de [^"]*: pronto\\. Abre o rascunho no dash\\."`));
    expect(out).toMatch(new RegExp(`<a href="/crm/leads/${p.lead_id}/relatorio" aria-label="Relatório de [^"]*: pronto\\. Abre o rascunho no dash\\."`));
    // nenhuma rota pública de proposta ou relatório sai do quadro: /p/<token> (sem /demo ou /site) e /r/<token> são de quem publica
    for (const c of todos.map((x) => cartao(x))) expect(c).not.toMatch(/href="\/r\/|href="\/p\/[^"/]+"/);
  });

  it("demonstração e site abrem a página pública só quando ela existe", () => {
    const p = um("pronto");
    expect(linkDaPeca(p, "demo")).toBe(`/p/${p.token}/demo`);
    expect(linkDaPeca(p, "site")).toBe(`/p/${p.token}/site`);
    const gerando = um("gerando", 1); // a demo está pronta, mas o pacote ainda gera: a página pública não responde
    expect(gerando.etapas.demo.status).toBe("pronto");
    expect(linkDaPeca(gerando, "demo")).toBeNull();
    const magro: PacoteNoQuadro = { ...p, etapas: { ...p.etapas, site: { status: "aguardando", tentativas: 0, motivo: "o lead não tem texto próprio para o site" } } };
    expect(linkDaPeca(magro, "site")).toBeNull();
    expect(esperasDoPacote(magro)).toEqual([
      { rotulos: "Site proposto", motivo: "o lead não tem texto próprio para o site" },
    ]);
    const out = cartao(magro);
    expect(out).toContain("Site proposto: o lead não tem texto próprio para o site");
    expect(out).not.toContain(`/p/${p.token}/site`);
  });
});

describe("CartaoPacote", () => {
  it("mensagem da Helena parada: 'Refazer pela atendente' habilitado para quem pode refazer, e só para quem pode", () => {
    const parada = { ...um("pronto"), status: "revisar_humano", etapas: { ...um("pronto").etapas, mensagem: { status: "falhou" } } } as unknown as PacoteNoQuadro;
    const pode = cartao(parada);
    expect(pode).toMatch(/<button[^>]*>Refazer pela atendente<\/button>/);
    expect(pode).not.toMatch(/<button[^>]*disabled[^>]*>Refazer pela atendente/);
    expect(cartao(parada, { podeRefazer: false })).not.toContain(">Refazer pela atendente<");
    expect(cartao(parada, { refazendo: `${parada.id}:site` })).toContain("Devolvendo à atendente");
    // o selo diz o que parou: a mensagem, não o site; o revisar_humano do site segue "Site para revisar"
    expect(pode).toContain("Mensagem para revisar");
    expect(pode).not.toContain("Site para revisar");
    const site = { ...um("pronto"), status: "revisar_humano" } as unknown as PacoteNoQuadro;
    expect(cartao(site)).toContain("Site para revisar");
    expect(cartao(site)).not.toContain("Refazer pela atendente");
    expect(demoPacotes("helena-parou").map((p) => caminhoDoRefazer(p))).toEqual(["mensagem"]);
  });

  it("mostra empresa, nicho, perfil, a necessidade principal com gravidade e as quatro peças na ordem", () => {
    const out = cartao(um("pronto"));
    expect(out).toContain("Padaria Exemplo do Bairro");
    expect(out).toContain("Alimentação · Empresa local · Cidade Exemplo, SC");
    expect(out).toContain("Gravidade alta: site lento no celular.");
    const ordem = ["Relatório", "Proposta", "Demonstração", "Site proposto"].map((r) => out.indexOf(`</span>${r}</span>`));
    expect(ordem.every((i) => i > 0)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    expect(out).toContain("4 de 4 peças");
    expect(out.match(/<li title="/g)).toHaveLength(4);
    // estado nunca só por cor: toda peça tem a palavra (no nome acessível) e o selo de pronto leva o ponto
    expect(out.match(/aria-label="[^"]*: pronto\./g)).toHaveLength(4);
    expect(out.match(/au-badge__dot/g)!.length).toBeGreaterThanOrEqual(5);
  });

  it("em Pronto: Revisar e enviar é secundário, e as páginas abrem em nova aba sem dar o endereço de origem", () => {
    const p = um("pronto");
    const out = cartao(p);
    expect(out).toMatch(/<button type="button" class="au-btn au-btn--secondary au-btn--sm">Revisar e enviar<\/button>/);
    expect(out).toContain(`href="/p/${p.token}/demo" target="_blank" rel="noopener noreferrer"`);
    expect(out).toContain(`href="/p/${p.token}/site" target="_blank" rel="noopener noreferrer"`);
    expect(out).not.toContain("<iframe");
    expect(out).not.toContain("Gerar de novo");
  });

  it("em Gerando: cada peça diz o passo, e não há ação nenhuma (ninguém clica para gerar)", () => {
    const out = cartao(um("gerando"));
    expect(out).toContain("escrevendo");
    expect(out).toContain("na fila");
    expect(out).toContain("2 de 4 peças");
    expect(out).not.toContain("<button");
    expect(out).not.toContain('href="/p/');
  });

  it("falha: erro em frase, a tentativa e Gerar de novo só para quem pode", () => {
    const p = um("falhou");
    expect(falhasDoPacote(p)).toEqual([{ etapa: "demo", rotulo: "Demonstração", erro: "A demonstração saiu com telefone no texto e foi barrada", tentativa: "Tentativa 3 de 3" }]);
    const gestor = cartao(p);
    expect(gestor).toContain("<strong>Demonstração falhou.</strong> A demonstração saiu com telefone no texto e foi barrada");
    expect(gestor).toContain("Tentativa 3 de 3");
    expect(gestor).toMatch(/<button type="button" class="au-btn au-btn--secondary au-btn--sm">Gerar de novo<\/button>/);
    expect(gestor).not.toContain("Revisar e enviar");
    const atendente = cartao(p, { podeRefazer: false });
    expect(atendente).toContain("Demonstração falhou.");
    expect(atendente).not.toContain("Gerar de novo");
    expect(cartao(p, { refazendo: `${p.id}:demo` })).toMatch(/aria-busy="true" disabled="">Gerando de novo/);
  });

  it("parado: diz que a geração parou e oferece Gerar de novo só para quem pode", () => {
    const p = { ...um("gerando"), atualizado_em: haMin(30) };
    const parada = paradaDoPacote(p, AGORA);
    const gestor = cartao(p, { parada });
    expect(gestor).toContain("<strong>A geração parou.</strong> Nada avança há mais de 10 minutos.");
    expect(gestor).toMatch(/<button type="button" class="au-btn au-btn--secondary au-btn--sm">Gerar de novo<\/button>/);
    expect(cartao(p, { parada, podeRefazer: false })).toContain("A geração parou.");
    expect(cartao(p, { parada, podeRefazer: false })).not.toContain("<button");
    expect(cartao(p, { parada, refazendo: `${p.id}:demo` })).toMatch(/aria-busy="true" disabled="">Gerando de novo/);
    expect(cartao(p)).not.toContain("A geração parou.");
  });

  it("triagem desfeita: o cartão diz, e não oferece revisar nem enviar", () => {
    const p = { ...um("pronto"), triagemDesfeita: true };
    const out = cartao(p);
    expect(out).toContain("Triagem desfeita: o lead não está mais qualificado, e este pacote não vai para envio.");
    expect(out).not.toContain("Revisar e enviar");
    expect(cartao(um("pronto"))).not.toContain("Triagem desfeita");
    expect(cartao({ ...um("enviado"), triagemDesfeita: true })).not.toContain("Triagem desfeita");
  });

  it("enviado: diz quando e, se foi a própria pessoa, por quem; sem botão", () => {
    const p = um("enviado");
    const out = cartao(p, { usuarioId: p.enviado_por! });
    expect(out).toMatch(/enviado em \d{1,2} de [a-zç]{3}/);
    expect(out).toContain("Enviado por você");
    expect(out).not.toContain("<button");
    expect(cartao(p, { usuarioId: "outra-pessoa" })).not.toContain("por você");
  });

  it("o foco de teclado marca o cartão sem depender de cor só", () => {
    expect(cartao(um("pronto"), { focado: true })).toMatch(/data-foco="" aria-current="true"/);
    expect(cartao(um("pronto"))).not.toContain("aria-current");
  });

  it("sem necessidade válida, diz que não foi observada em vez de inventar", () => {
    expect(cartao({ ...um("pronto"), principal: null })).toContain("Necessidade não observada.");
  });
});

describe("teclado", () => {
  const colunas = [["a", "b"], [], ["c", "d", "e"]];
  it("j e k andam na ordem de leitura e param nas pontas; sem foco, começa no primeiro", () => {
    expect(mover(colunas, null, "j")).toBe("a");
    expect(mover(colunas, "a", "j")).toBe("b");
    expect(mover(colunas, "b", "ArrowDown")).toBe("c");
    expect(mover(colunas, "c", "k")).toBe("b");
    expect(mover(colunas, "a", "ArrowUp")).toBe("a");
    expect(mover(colunas, "e", "j")).toBe("e");
    expect(mover([[], [], []], null, "j")).toBeNull();
    expect(mover(colunas, "sumiu", "j")).toBe("a");
  });

  it("setas dos lados pulam coluna vazia e mantêm a altura quando dá", () => {
    expect(mover(colunas, "b", "ArrowRight")).toBe("d");
    expect(mover(colunas, "e", "ArrowLeft")).toBe("b");
    expect(mover(colunas, "a", "ArrowLeft")).toBe("a");
  });

  it("usa o ouvinte único do Shell; enviar não tem tecla, e `/` é do Shell (o filtro só se marca como busca da tela)", () => {
    const tela = fonte("QuadroPacotes.tsx");
    expect(tela).toContain('from "@/app/crm/_shell/useAtalhos"');
    expect(tela).not.toMatch(/addEventListener\("keydown"/);
    const mapa = tela.slice(tela.indexOf("useMemo<MapaDeAtalhos>"), tela.indexOf("useAtalhos(mapa)"));
    expect(mapa).toMatch(/Enter:/);
    expect(mapa).toMatch(/\br: \(\)/);
    expect(mapa).toMatch(/Escape:/);
    expect(mapa).not.toMatch(/marcar|"\/"/);
    expect(ler("app/crm/_shell/Shell.tsx")).toContain("[data-busca-da-tela]");
  });
});

describe("enviar é clique humano", () => {
  const sheet = fonte("SheetRevisar.tsx");
  const acoes = fonte("actions.ts");

  it("o botão de marcar nasce desarmado e só arma depois da guarda de 400 ms; o foco vai para o texto", () => {
    expect(GUARDA_DO_ENVIO_MS).toBe(400);
    expect(sheet).toMatch(/useState\(false\);\s*\n\s*const \[ocupado/);
    expect(sheet).toMatch(/setTimeout\(\(\) => setArmado\(true\), GUARDA_DO_ENVIO_MS\)/);
    expect(sheet).toMatch(/disabled=\{!podeEnviar \|\| !armado \|\| ocupado \|\| semTexto\}/);
    expect(sheet).toMatch(/if \(!armado \|\| ocupado \|\| !podeEnviar \|\| semTexto\) return;/);
    expect(sheet).toMatch(/campo\.current\?\.focus/);
    expect(sheet).not.toMatch(/autoFocus|onKeyDown|type="submit"|<form/);
  });

  it("o texto da caixa, como a pessoa deixou, vai junto com a marcação e fica no registro do envio", () => {
    expect(sheet).toMatch(/await aoMarcar\(pacote\.id, texto\)/);
    expect(fonte("QuadroPacotes.tsx")).toMatch(/await marcarPacoteEnviado\(id, texto\)/);
    expect(acoes).toMatch(/marcarEnviado\(ctx, [^;]*textoEnviado/);
    expect(sheet).toContain("A edição vale para a cópia e fica no registro do envio.");
  });

  it("gerar de novo num pacote que não falhou nem parou é recusado com frase de gente", () => {
    expect(acoes).toMatch(/e instanceof PacoteNaoRefazivel\) return \{ ok: false, erro: /);
  });

  it("os textos dizem que o Hub não envia, e o leitor lê o motivo", () => {
    expect(sheet).toContain("O Hub não envia nada. Copie a mensagem, envie pelo seu WhatsApp e depois marque aqui.");
    expect(sheet).toContain("Seu papel lê o pacote, mas não marca envio.");
    expect(sheet).toContain("Copiar mensagem");
    expect(sheet).toContain("Marquei como enviado");
  });

  it("nenhum arquivo da tela fala com canal, fila de envio ou rede: a única escrita de envio é a ação que marca", () => {
    for (const [nome, src] of fontes) {
      expect(src, nome).not.toMatch(/fetch\(|canais|ponte|whatsapp\.|wa\.me|api\.whatsapp|sendMessage|enviarMensagem|registrarSaida|runSequence|mailer/i);
    }
    expect(acoes).toContain('marcarEnviado(ctx,');
    expect(acoes).toContain('exigir(ctx, "pacote.refazer")');
    expect(acoes).not.toMatch(/\.from\(|\.insert\(|\.update\(/);
    expect(acoes.match(/export async function/g)).toHaveLength(6);
    // Só o sheet chama a ação de marcar, e só dentro do clique do botão.
    const quemMarca = fontes.filter(([, src]) => /marcarPacoteEnviado\(/.test(src)).map(([n]) => n);
    expect(quemMarca.sort()).toEqual(["QuadroPacotes.tsx", "actions.ts"]);
    expect(fonte("QuadroPacotes.tsx").match(/marcarPacoteEnviado\(/g)).toHaveLength(1);
    expect(fonte("QuadroPacotes.tsx")).not.toMatch(/useEffect\([^)]*marcar/);
  });

  it("a página decide o que cada papel pode pela matriz, e erro de leitura não vira quadro vazio", () => {
    const page = fonte("page.tsx");
    expect(page).toContain('pode(ctx.papel, "pacote.enviar")');
    expect(page).toContain('pode(ctx.papel, "pacote.refazer")');
    expect(page).toMatch(/catch \(e\) \{[\s\S]*erroDeCarga = /);
    expect(page).not.toMatch(/papel === |papel !== /);
  });
});

describe("a régua do DS", () => {
  const css = fonte("pacotes.css").replace(/\/\*[\s\S]*?\*\//g, "");

  it("cor só por token: nenhum hex, nenhum rgb solto, nenhuma opacidade em texto", () => {
    for (const [nome, src] of fontes) {
      expect(src, nome).not.toMatch(/#[0-9a-fA-F]{3,8}\b(?![\w-])/);
      expect(src, nome).not.toMatch(/\brgba?\(|\bhsla?\(/);
    }
    expect(css.replace(/@keyframes[^}]*\{[^}]*\}[^}]*\}/g, "")).not.toMatch(/opacity\s*:/);
  });

  it("dois acentos, ametista e laranja; e todo token usado existe em tokens.css ou no DS", () => {
    const tudo = fontes.map(([, s]) => s).join("\n");
    const usados = new Set([...tudo.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]).filter((t) => !t.startsWith("--pct-")));
    const ds = ler("app/ui/tokens.css") + ler("app/ui/noite-e-vidro.css");
    for (const t of usados) expect(ds, t).toMatch(new RegExp(`${t}\\s*:`));
    const acentos = new Set([...usados].filter((t) => /^--(ametista|pinho|laranja)$/.test(t)));
    expect([...acentos].sort()).toEqual(["--ametista", "--laranja"]);
    expect(css).not.toMatch(/var\(--fumaca\)[^;]*;[^}]*font|color: var\(--fumaca\)(?![^}]*\})/);
  });

  it("raio só da escala, movimento só com token e só em opacidade ou cor, com saída para movimento reduzido", () => {
    for (const r of css.matchAll(/border-radius\s*:\s*([^;]+);/g)) expect(r[1].trim(), r[0]).toMatch(/^var\(--raio-(2xs|xs|sm|md|lg|xl|full)\)$/);
    expect(css).not.toMatch(/\d+m?s\b(?![\w-])/);
    for (const k of css.matchAll(/@keyframes ([\w-]+)/g)) expect(k[1]).toMatch(/^hub-pct-/);
    expect(css).not.toMatch(/transform\s*:|translate|scale\(/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*animation: none/);
    expect(css).not.toMatch(/backdrop-filter/);
  });

  it("o CSS da área está ligado, e o cartão usa o vidro estático do DS", () => {
    expect(ler("app/globals.css")).toContain('@import "./ui/areas/pacotes.css";');
    expect(ler("app/ui/noite-e-vidro.css")).toContain('@source "../../components/crm/pacotes";');
    expect(ler("app/globals.css")).toContain('@import "./ui/areas/propostas.css";');
    expect(fonte("CartaoPacote.tsx")).toContain('className="pj-card"');
  });

  it("os exemplos são fictícios: nenhum telefone, e-mail ou domínio de verdade", () => {
    const demo = fonte("demo.ts");
    expect(demo).not.toMatch(/\(\d{2}\)|9\d{4}-\d{4}|@[\w-]+\.(com|br)/);
    expect(demo.match(/https?:\/\/[^\s/`]+/g)!.every((u) => u.endsWith(".example"))).toBe(true);
    for (const p of todos) expect(p.lead.nome).toMatch(/Exemplo/);
  });
});

describe("os estados da tela inteira", async () => {
  const { default: QuadroPacotes } = await import("./QuadroPacotes");
  const tela = (pacotes: PacoteNoQuadro[], extra: Partial<Parameters<typeof QuadroPacotes>[0]> = {}) =>
    html(<QuadroPacotes pacotes={pacotes} filtros={SEM_FILTROS} podeEnviar podeRefazer usuarioId="u" demo={{}} {...extra} />);

  it("primeiro uso: o texto exato da spec e o caminho para os leads", () => {
    const out = tela([]);
    expect(out).toContain("Nenhum pacote ainda.");
    expect(out).toContain("Eles nascem sozinhos quando um lead é qualificado com uma necessidade média ou alta.");
    expect(out).toMatch(/href="\/crm\/leads"[^>]*>Ver leads</);
    expect(out).not.toContain("pct-quadro");
  });

  it("cheio: três colunas com a contagem, e Pronto zerado diz que nada espera envio", () => {
    const out = tela(todos);
    // os quatro números do alto e a grade com um cartão por pacote
    for (const rotulo of ["Gerando", "Prontos para revisar", "Falharam", "Enviados esta semana"]) expect(out).toContain(`>${rotulo}</span><strong`);
    expect(out.match(/<article /g)).toHaveLength(todos.length);
    expect(out).not.toContain("pct-quadro");
    expect(tela(demoPacotes("sem-prontos"))).not.toContain("Revisar o próximo");
    expect(tela(todos, { filtros: { ...SEM_FILTROS, nicho: "nenhum" } })).toContain("Nenhum pacote com esses filtros.");
  });

  it("quadro cortado no limite: avisa que os mais antigos ficaram de fora das contagens e dos filtros", () => {
    const aviso = "Mostrando os 500 pacotes mais recentes. Os mais antigos não entram nas contagens nem nos filtros.";
    expect(tela(todos, { cortadoEm: 500 })).toContain(aviso);
    expect(tela(todos)).not.toContain("pacotes mais recentes");
    const page = fonte("page.tsx");
    expect(page).toMatch(/cortadoEm=\{quadroCortado\(pacotes\) \? LIMITE_DO_QUADRO : null\}/);
    expect(page).toMatch(/agora=\{Date\.now\(\)\}/);
  });

  it("os exemplos do quadro não mostram pacote parado por engano, e o estado cheio tem um parado de verdade", () => {
    const out = tela(todos, { agora: AGORA });
    expect(out.match(/A geração parou\./g)).toHaveLength(1);
    expect(tela(todos)).not.toContain("A geração parou.");
  });

  it("erro de carga: diz o que houve e oferece tentar de novo, sem fingir vazio", () => {
    const out = tela([], { erroDeCarga: "O servidor não respondeu à leitura." });
    expect(out).toContain("Não deu para carregar os pacotes.");
    expect(out).toContain("Tentar de novo");
    expect(out).not.toContain("Nenhum pacote ainda.");
  });

  it("o sheet aberto mostra o texto da Helena com os links e os dois botões; o leitor vê o de marcar desabilitado", () => {
    const p = um("pronto");
    const out = tela(todos, { demo: { aberto: p.id } });
    expect(out).toContain(`/p/${p.token}/demo`);
    expect(out).toMatch(/<textarea[^>]*id="pct-sheet-texto"[^>]*>Boa tarde! Aqui é a Helena, do atendimento da Nexyo\. Olhei com calma a presença online da Padaria Exemplo/);
    expect(out).toContain("Copiar mensagem");
    expect(out).toMatch(/<button type="button" class="nx-button nx-button--primary" disabled=""[^>]*>Marquei como enviado/);
    expect(tela(todos, { demo: { aberto: p.id }, podeEnviar: false })).toContain("Seu papel lê o pacote, mas não marca envio.");
  });
});

describe("prancha v27: resumo, tempo e ordem da grade", () => {
  it("os quatro números: gerando, prontos, falharam e enviados nos últimos 7 dias", () => {
    const r = resumoDoQuadro(todos, AGORA);
    expect(r.gerando).toBe(todos.filter((p) => p.status === "gerando").length);
    expect(r.prontos).toBe(todos.filter((p) => p.status === "pronto").length);
    expect(r.falharam).toBe(1);
    expect(resumoDoQuadro([{ status: "enviado", enviado_em: haMin(8 * 1440), triagemDesfeita: false }], AGORA).enviados).toBe(0);
    expect(resumoDoQuadro([{ status: "enviado", enviado_em: haMin(2 * 1440), triagemDesfeita: false }], AGORA).enviados).toBe(1);
  });
  it("há quanto tempo, sem o há", () => {
    expect(haQuanto(haMin(0), AGORA)).toBe("agora");
    expect(haQuanto(haMin(40), AGORA)).toBe("40 min");
    expect(haQuanto(haMin(180), AGORA)).toBe("3 h");
    expect(haQuanto(haMin(1440), AGORA)).toBe("1 dia");
    expect(haQuanto(haMin(3 * 1440), AGORA)).toBe("3 dias");
    expect(dataCurta("2026-11-20T15:00:00Z")).toBe("20 de nov");
    expect(dataCurta(null)).toBeNull();
  });
  it("a grade vai de pronto a gerando, falhou e enviado", () => {
    const ordem = ordemDaGrade(montarQuadro(todos, SEM_FILTROS)).map((p) => p.status);
    const rank = { pronto: 0, aguardando_prancheta: 1, gerando: 1, revisar_humano: 2, falhou: 2, enviado: 3 } as const;
    expect([...ordem].sort((a, b) => rank[a] - rank[b])).toEqual(ordem);
    expect(ordem).toHaveLength(todos.length);
  });
});
