const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const SEQUENCIA = /[+(]?\d[\d\s().+-]*\d\)?/g;

function trocar(m) {
  if (m.replace(/\D/g, "").length < 8) return m;
  const abre = (m.match(/\(/g) ?? []).length;
  const fecha = (m.match(/\)/g) ?? []).length;
  const antes = m.startsWith("(") && abre > fecha ? "(" : "";
  const depois = m.endsWith(")") && fecha > abre ? ")" : "";
  return `${antes}[telefone]${depois}`;
}

export function mascarar(texto, corte = 600) {
  const t = String(texto ?? "").replace(EMAIL, "[e-mail]").replace(SEQUENCIA, trocar);
  return t.slice(0, corte);
}
