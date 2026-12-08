/** Mac, iPhone e iPad usam ⌘ onde os outros usam Ctrl. */
export function isApplePlatform(platform = navigator.platform, userAgent = navigator.userAgent): boolean {
  return /Mac|iPhone|iPad/.test(platform) || /Macintosh/.test(userAgent)
}

/** A tecla de atalho do aparelho, para mostrar ao lado de uma letra ("Ctrl K", "⌘ K"). */
export function shortcutLabel(platform?: string, userAgent?: string): string {
  return isApplePlatform(platform, userAgent) ? '⌘' : 'Ctrl'
}
