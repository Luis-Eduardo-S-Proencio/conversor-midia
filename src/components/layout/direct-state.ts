/** Marca da tela que foi a primeira aberta, mesmo depois de um redirecionamento (que troca a chave da entrada). */
export const DIRECT_STATE = { direct: true }

/** Passos de painéis que estavam abertos quando a página foi recarregada (ver app/close-overlays-on-load.ts). */
export const closedStepsOf = (state: unknown): number => {
  const steps = typeof state === 'object' && state !== null ? (state as { closedSteps?: unknown }).closedSteps : undefined
  return typeof steps === 'number' ? steps : 0
}

export const isDirect = (state: unknown): boolean => typeof state === 'object' && state !== null && (state as { direct?: unknown }).direct === true
