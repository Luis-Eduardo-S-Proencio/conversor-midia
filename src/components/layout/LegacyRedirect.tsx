import { Navigate, useLocation } from 'react-router'
import { redirectTarget } from '../../app/tool-addresses'
import { DIRECT_STATE } from './direct-state'

/**
 * Endereço antigo de uma ferramenta que entrou em outra: leva à função equivalente, sem empilhar no histórico e
 * com o que o endereço trazia. Arquivos entregues por outra tela seguem junto (ficam na memória da aba).
 */
export function LegacyRedirect({ to }: { to: string }) {
  const { key, search, hash, state } = useLocation()
  const base: object = typeof state === 'object' && state !== null ? state : {}
  return <Navigate to={redirectTarget(to, search, hash)} state={key === 'default' ? { ...base, ...DIRECT_STATE } : base} replace />
}
