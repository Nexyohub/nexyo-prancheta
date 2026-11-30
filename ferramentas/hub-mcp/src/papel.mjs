// O servidor só registra as ferramentas do papel do pedido (HUB_PAPEL), com a lista de agentes/permissoes.json.
// Segunda trava, além de --allowedTools do claude. Papel ausente ou desconhecido: erro (fail closed).
export function filtrarPorPapel(lista, papel, permissoes) {
  const cfg = typeof papel === "string" && Object.hasOwn(permissoes.papeis, papel) ? permissoes.papeis[papel] : null;
  if (!cfg) throw new Error(`papel desconhecido ou ausente (HUB_PAPEL): ${String(papel).slice(0, 40)}`);
  return lista.filter((f) => cfg.ferramentas.includes(f.nome));
}
