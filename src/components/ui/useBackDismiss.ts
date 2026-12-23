import { useEffect, useId, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router'

/** Os painéis abertos, de baixo para cima, guardados no passo do histórico. */
export function overlaysOf(state: unknown): string[] {
  const list = typeof state === 'object' && state !== null ? (state as { overlays?: unknown }).overlays : undefined
  return Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : []
}

/** pending: o passo foi pedido e ainda não chegou; active: o passo está no topo do histórico. */
type Phase = 'none' | 'pending' | 'active'

/**
 * Painel ou diálogo aberto empilha um passo no histórico (mesmo endereço, sem rolar a página).
 * Assim o voltar do navegador, o gesto do Android e o botão voltar do app instalado fecham o
 * painel primeiro, em vez de sair da tela. Fechar pelo próprio painel (✕, Esc, arrastar) desfaz
 * esse passo, para o histórico não acumular entradas mortas. Um painel pode abrir sobre outro (uma
 * confirmação sobre a folha de um grupo): o passo guarda a pilha, e cada um só fecha quando sai dela.
 *
 * Com `historyId` fixo, o painel pode voltar aberto: quem sai da tela por um link dele, sem substituir o passo,
 * encontra o painel de novo ao voltar (o menu do celular).
 */
export function useBackDismiss(open: boolean, onDismiss: () => void, historyId?: string): void {
  const generated = useId()
  const id = historyId ?? generated
  const navigate = useNavigate()
  const location = useLocation()
  const phase = useRef<Phase>('none')
  const dismiss = useRef(onDismiss)
  // Lidos no momento de empilhar, sem fazer o efeito de abrir rodar a cada mudança de endereço.
  const current = useRef(location)

  useEffect(() => {
    dismiss.current = onDismiss
    current.current = location
  })

  // Abriu: empilha o passo.
  useEffect(() => {
    if (!open || phase.current !== 'none') return
    const { pathname, search, hash, state } = current.current
    // Voltou a uma tela que já tinha o painel aberto: o passo é o que está no topo, sem empilhar outro.
    if (overlaysOf(state).includes(id)) {
      phase.current = 'active'
      return
    }
    phase.current = 'pending'
    const base = typeof state === 'object' && state !== null ? state : {}
    void navigate({ pathname, search, hash }, { state: { ...base, overlays: [...overlaysOf(state), id] }, preventScrollReset: true })
  }, [open, id, navigate])

  // Acompanha o topo do histórico: o passo chegou, ou saiu (voltar) e então o painel fecha.
  useEffect(() => {
    const stacked = overlaysOf(location.state).includes(id)
    if (phase.current === 'pending' && stacked) phase.current = 'active'
    else if (phase.current === 'active' && !stacked) {
      phase.current = 'none'
      dismiss.current()
    }
  }, [location, id])

  // Fechou pelo próprio painel: desfaz o passo, se ele estiver no topo.
  useEffect(() => {
    if (open || phase.current === 'none') return
    const wasActive = phase.current === 'active'
    phase.current = 'none'
    if (wasActive && overlaysOf(current.current.state).at(-1) === id) void navigate(-1)
  }, [open, id, navigate])
}
