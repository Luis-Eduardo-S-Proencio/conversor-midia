import { useEffect, useLayoutEffect, useRef } from 'react'

export interface EditorShortcuts {
  undo: () => void
  redo: () => void
  /** Apaga o que está selecionado. Sem isso, a tecla não faz nada. */
  onDelete?: () => void
  /** Move o que está selecionado: −1, 0 ou 1 em cada eixo; com Shift, 10. */
  onNudge?: (dx: number, dy: number) => void
  /** Ctrl+C e Ctrl+V com algo da prévia; sem isso, as teclas ficam com o navegador. */
  onCopy?: () => void
  onPaste?: () => void
}

const ARROWS: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

/** Campos em que Ctrl+Z desfaz o que foi escrito neles. */
const TEXT_INPUT = 'textarea, [contenteditable="true"], input:not([type="range"], [type="checkbox"], [type="radio"], [type="button"], [type="file"], [type="color"])'

/** Controles que já usam as setas (ou Delete) para si. */
const OWN_KEYS = `${TEXT_INPUT}, input, select, video, audio, [role="slider"], [role="tab"], [role="radio"], [role="option"], [role="menuitem"]`

/**
 * Teclas dos editores: Ctrl+Z desfaz, Ctrl+Y (ou Ctrl+Shift+Z) refaz, Delete apaga e as setas movem o que está
 * selecionado. Campos de texto, controles e elementos que já trataram a tecla ficam com ela. `openDialogs` é
 * quantos diálogos do próprio editor estão abertos (o grupo, no celular): com outro por cima, nada acontece.
 */
export function useEditorShortcuts(shortcuts: EditorShortcuts, { enabled, openDialogs }: { enabled: boolean; openDialogs: number }): void {
  const current = useRef(shortcuts)
  useLayoutEffect(() => {
    current.current = shortcuts
  })

  useEffect(() => {
    if (!enabled) return
    function handleKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || document.querySelectorAll('dialog[open]').length > openDialogs) return
      const target = event.target instanceof Element ? event.target : null
      const { undo, redo, onDelete, onNudge, onCopy, onPaste } = current.current
      const key = event.key.toLowerCase()

      if (event.ctrlKey || event.metaKey) {
        if (target?.closest(TEXT_INPUT)) return
        const clipboard = key === 'c' ? onCopy : key === 'v' ? onPaste : undefined
        // Um trecho da página selecionado: quem copia é o navegador.
        if (clipboard && !(key === 'c' && getSelection()?.toString())) {
          event.preventDefault()
          clipboard()
          return
        }
        const redoing = key === 'y' || (key === 'z' && event.shiftKey)
        if (!redoing && key !== 'z') return
        event.preventDefault()
        if (redoing) redo()
        else undo()
        return
      }

      if (target?.closest(OWN_KEYS)) return
      const arrow = ARROWS[event.key]
      if (arrow && onNudge) {
        event.preventDefault()
        const step = event.shiftKey ? 10 : 1
        onNudge(arrow[0] * step, arrow[1] * step)
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && onDelete) {
        event.preventDefault()
        onDelete()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [enabled, openDialogs])
}
