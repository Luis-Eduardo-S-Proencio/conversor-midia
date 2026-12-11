/** Mac, iPhone e iPad usam ⌘ onde os outros usam Ctrl. */
export function isApplePlatform(platform = navigator.platform, userAgent = navigator.userAgent): boolean {
  return /Mac|iPhone|iPad/.test(platform) || /Macintosh/.test(userAgent)
}

/**
 * A tecla Control como o aparelho a mostra ("Ctrl"; "⌃" no Mac). A pesquisa usa Control também no Mac: ⌘ Espaço
 * é do Spotlight.
 */
export function controlLabel(platform?: string, userAgent?: string): string {
  return isApplePlatform(platform, userAgent) ? '⌃' : 'Ctrl'
}

/** Ctrl+Espaço, o atalho da pesquisa. Sem outras teclas juntas: Ctrl+Shift+Espaço e afins ficam para o sistema. */
export function isSearchShortcut(event: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): boolean {
  return (event.code === 'Space' || event.key === ' ') && event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey
}
