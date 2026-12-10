/**
 * Uma aba aberta antes de uma versão nova do site continua com o código antigo, que pede os Workers pelo nome
 * antigo (com o hash). Os de uso raro não ficam guardados até alguém usar, e o servidor já não os tem: o Worker
 * não abre. Para explicar à pessoa o que houve, confere-se o index.html que o servidor entrega agora.
 */

export type SiteState = 'updated' | 'current' | 'unreachable'

/** Tempo máximo da conferência: a mensagem de erro não pode ficar esperando a rede. */
const TIMEOUT_MS = 5000

/** O index.html servido agora não carrega o código desta aba: o site mudou de versão. */
export const servesOtherVersion = (entryScript: string, servedHtml: string): boolean => !servedHtml.includes(entryScript)

/** O caminho do código principal desta aba (no build, `/assets/index-<hash>.js`). */
function entryScript(): string | null {
  const script = document.querySelector<HTMLScriptElement>('script[type="module"][src]')
  return script ? new URL(script.src).pathname : null
}

export async function siteState(): Promise<SiteState> {
  const entry = entryScript()
  if (!entry) return 'current'
  try {
    // `no-store`: direto do servidor, sem o cache HTTP e sem o service worker (que devolveria o index.html guardado).
    const response = await fetch('/', { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!response.ok) return 'unreachable'
    return servesOtherVersion(entry, await response.text()) ? 'updated' : 'current'
  } catch (error) {
    if (import.meta.env.DEV) console.error(error) // detalhe técnico só em desenvolvimento
    return 'unreachable'
  }
}
