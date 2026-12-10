/**
 * Tema claro ou escuro (o padrão). A escolha fica no aparelho (`localStorage`) e vale para as outras abas abertas.
 * `public/tema.js` aplica a escolha guardada antes da primeira pintura; aqui fica a troca com a página aberta.
 */
import { useSyncExternalStore } from 'react'

export type Theme = 'dark' | 'light'

export const THEME_KEY = 'media-tools:tema'

/** Cor da barra do navegador (meta theme-color) em cada tema: o fundo da página. */
const BAR_COLOR: Record<Theme, string> = { dark: '#0b0b0d', light: '#f5f5f7' }

/** Quanto dura a troca das cores; o mesmo valor de `--dur-3`. */
const SWITCH_MS = 320

const CHANGE = 'media-tools:tema'

export function currentTheme(): Theme {
  return document.documentElement.dataset['theme'] === 'light' ? 'light' : 'dark'
}

function apply(theme: Theme): void {
  const root = document.documentElement
  if (theme === 'light') root.dataset['theme'] = 'light'
  else delete root.dataset['theme']
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLOR[theme])
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme)
  window.dispatchEvent(new Event(CHANGE))
}

let switching = 0

/** Troca as cores de uma vez, com uma transição curta (sem ela, com "reduzir movimento"). */
export function setTheme(theme: Theme): void {
  if (theme === currentTheme()) return
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch (error) {
    // Armazenamento bloqueado: o tema vale só até fechar a aba.
    if (import.meta.env.DEV) console.warn('Tema não guardado:', error)
  }
  const root = document.documentElement
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    apply(theme)
    return
  }
  root.classList.add('theme-switching')
  apply(theme)
  window.clearTimeout(switching)
  switching = window.setTimeout(() => root.classList.remove('theme-switching'), SWITCH_MS)
}

function subscribe(onChange: () => void): () => void {
  // Outra aba trocou: esta acompanha, sem animar (a pessoa não está olhando para ela).
  const fromOtherTab = (event: StorageEvent) => {
    if (event.key === THEME_KEY) apply(event.newValue === 'light' ? 'light' : 'dark')
  }
  window.addEventListener(CHANGE, onChange)
  window.addEventListener('storage', fromOtherTab)
  return () => {
    window.removeEventListener(CHANGE, onChange)
    window.removeEventListener('storage', fromOtherTab)
  }
}

export function useTheme(): [Theme, (theme: Theme) => void] {
  const theme = useSyncExternalStore(subscribe, currentTheme, () => 'dark' as const)
  return [theme, setTheme]
}
