/**
 * Página carregada de novo (recarregar, "Atualizar app"): o navegador guarda o passo do painel que estava aberto, e o
 * menu, que reabre ao voltar (useBackDismiss), abriria sozinho na versão nova. Tira a marca só da entrada atual.
 * Importado antes do roteador, que lê history.state ao ser criado.
 */
const state = window.history.state as { usr?: { overlays?: unknown } | null } | null
if (state?.usr?.overlays) {
  const { overlays: _closed, ...usr } = state.usr
  window.history.replaceState({ ...state, usr }, '')
}
