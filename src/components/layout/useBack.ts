import { useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { setNavDirection } from '../../app/nav-direction'
import { closedStepsOf, isDirect } from './direct-state'

/**
 * Voltar da barra superior. Quem chegou navegando dentro do app volta no histórico (para onde
 * estava, com a rolagem restaurada). Quem abriu um link direto vai para o "pai" lógico da tela
 * (`fallback`), sem empilhar: no app instalado não existe o voltar do navegador.
 * A primeira tela aberta é a única com a chave "default" no roteador; a que veio de um endereço antigo aberto
 * direto traz `direct` (ver LegacyRedirect), porque redirecionar troca a chave.
 */
export function useBack(fallback: string): () => void {
  const navigate = useNavigate()
  const { key, state } = useLocation()
  const direct = key === 'default' || isDirect(state)
  const steps = 1 + closedStepsOf(state)
  return useCallback(() => {
    setNavDirection('back')
    if (direct) void navigate(fallback, { replace: true, viewTransition: true })
    else void navigate(-steps)
  }, [navigate, fallback, direct, steps])
}
