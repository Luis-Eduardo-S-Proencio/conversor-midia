import { useEffect } from 'react'
import { isApplePlatform } from './shortcut-label'

/** Digitando num campo, colar é texto: não abre arquivo. */
function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
}

/** Fotos e vídeos colados (ex.: um print copiado), com nome quando a área de transferência não dá um. */
export function filesFromClipboard(data: DataTransfer | null): File[] {
  return Array.from(data?.files ?? []).filter((file) => file.type.startsWith('image/') || file.type.startsWith('video/'))
}

/**
 * Colar (Ctrl+V ou ⌘V) abre a imagem copiada, como soltar um arquivo. O arquivo vem da área de
 * transferência do próprio aparelho e não sai dele.
 */
export function usePasteFiles(onFiles: (files: File[]) => void, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return
    function handlePaste(event: ClipboardEvent) {
      if (isTextEntry(event.target)) return
      const files = filesFromClipboard(event.clipboardData)
      if (files.length === 0) return
      event.preventDefault()
      onFiles(files)
    }
    document.addEventListener('paste', handlePaste)
    return () => document.removeEventListener('paste', handlePaste)
  }, [onFiles, enabled])
}

/** Mac usa ⌘V; os demais, Ctrl+V. Só para o texto da dica. */
export function pasteShortcut(platform = navigator.platform, userAgent = navigator.userAgent): string {
  return isApplePlatform(platform, userAgent) ? '⌘V' : 'Ctrl+V'
}
