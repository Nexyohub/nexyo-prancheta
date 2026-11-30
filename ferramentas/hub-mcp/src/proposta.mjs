// Espelho mínimo de `ehPropostaDoc` (nexyo-financeiro/lib/hub/tipos.ts) que devolve a LISTA de erros, para o agente
// corrigir o rascunho. Troca pela rota do Hub quando `validarProposta` (B1) integrar. A regra que importa: prova e
// achado sem fonte são recusados (a prova da Nexyo não inventa cliente, CLAUDE.md seção 4).
const objeto = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
const texto = (x) => typeof x === "string" && x.trim() !== "";

const norm = (t) => String(t).trim().replace(/\s+/g, " ").toLowerCase();

/** `provas` (opcional): lista de cases reais. Fail-closed: proposta com prova e sem lista configurada é recusada. */
export function validarProposta(doc, { provas } = {}) {
  const e = [];
  if (!objeto(doc)) return ["doc: deve ser um objeto"];
  if (doc.versao !== 1) e.push("versao: deve ser 1");
  if (!texto(doc.titulo)) e.push("titulo: obrigatório");
  if (!texto(doc.prazo)) e.push("prazo: obrigatório");
  if (!objeto(doc.para) || !texto(doc.para.empresa)) e.push("para.empresa: obrigatório");
  else if (doc.para.contato !== undefined && typeof doc.para.contato !== "string") e.push("para.contato: deve ser texto");

  if (!Array.isArray(doc.diagnostico)) e.push("diagnostico: deve ser uma lista");
  else
    doc.diagnostico.forEach((a, i) => {
      if (!objeto(a)) return e.push(`diagnostico[${i}]: deve ser objeto`);
      for (const c of ["titulo", "evidencia", "fonte"]) if (!texto(a[c])) e.push(`diagnostico[${i}].${c}: obrigatório (achado sem fonte é palpite)`);
    });

  if (!Array.isArray(doc.escopo)) e.push("escopo: deve ser uma lista");
  else
    doc.escopo.forEach((s, i) => {
      if (!objeto(s) || !texto(s.nome)) e.push(`escopo[${i}].nome: obrigatório`);
      else if (!Array.isArray(s.entregaveis) || !s.entregaveis.every(texto)) e.push(`escopo[${i}].entregaveis: lista de textos não vazios`);
    });

  if (!objeto(doc.investimento)) e.push("investimento: obrigatório");
  else {
    if (typeof doc.investimento.condicoes !== "string") e.push("investimento.condicoes: deve ser texto");
    if (!Array.isArray(doc.investimento.itens)) e.push("investimento.itens: deve ser uma lista");
    else
      doc.investimento.itens.forEach((it, i) => {
        if (!objeto(it) || !texto(it.nome)) e.push(`investimento.itens[${i}].nome: obrigatório`);
        else if (typeof it.valor !== "number" || !Number.isFinite(it.valor) || it.valor < 0) e.push(`investimento.itens[${i}].valor: número >= 0`);
      });
  }

  if (!Array.isArray(doc.provas)) e.push("provas: deve ser uma lista");
  else
    doc.provas.forEach((p, i) => {
      if (!objeto(p)) return e.push(`provas[${i}]: deve ser objeto`);
      if (!texto(p.case)) e.push(`provas[${i}].case: obrigatório`);
      if (!texto(p.fonte)) e.push(`provas[${i}].fonte: obrigatória (case sem fonte é recusado)`);
    });
  if (Array.isArray(doc.provas) && doc.provas.length) {
    const permitidos = new Set((provas ?? []).map(norm));
    if (permitidos.size === 0) e.push("sem fonte de provas configurada");
    else
      doc.provas.forEach((p, i) => {
        if (objeto(p) && texto(p.case) && !permitidos.has(norm(p.case))) e.push(`provas[${i}].case: "${String(p.case).slice(0, 80)}" não está nas provas reais da Nexyo`);
      });
  }

  if (typeof doc.validadeDias !== "number" || !Number.isInteger(doc.validadeDias) || doc.validadeDias <= 0) e.push("validadeDias: inteiro > 0");
  return e;
}
