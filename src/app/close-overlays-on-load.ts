import { DIRECT_STATE } from '../components/layout/direct-state'

/**
 * Página carregada de novo (recarregar, "Atualizar app"): o navegador guarda o passo do painel que estava aberto, e o
 * menu, que reabre ao voltar (useBackDismiss), abriria sozinho na versão nova. Tira a marca só da entrada atual.
 * O passo em si continua no histórico, no mesmo endereço: `closedSteps` diz ao voltar quantos pular (useBack), senão o
 * primeiro toque na seta não faria nada.
 * Importado antes do roteador, que lê history.state ao ser criado.
 */
interface Step {
  [other: string]: unknown
  usr?: { [other: string]: unknown; overlays?: unknown; closedSteps?: number } | null
  /** O lugar da entrada na visita, contado pelo roteador (0: a primeira tela aberta). */
  idx?: number
}

export function withoutOverlays(state: Step | null): Step | null {
  if (!state?.usr || !Array.isArray(state.usr.overlays)) return state
  const { overlays, closedSteps = 0, ...usr } = state.usr
  const closed = closedSteps + (overlays as unknown[]).length
  // Embaixo deles está a primeira tela da visita: não há para onde voltar dentro do site.
  const first = (state.idx ?? 0) <= closed
  return { ...state, usr: { ...usr, closedSteps: closed, ...(first && DIRECT_STATE) } }
}

const current = window.history.state as Step | null
const cleaned = withoutOverlays(current)
if (cleaned !== current) window.history.replaceState(cleaned, '')
