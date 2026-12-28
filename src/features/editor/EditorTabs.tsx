import type { LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { cx } from '../../components/ui/cx'
import { Icon } from '../../components/ui/Icon'
import { panelId, tabId } from './panel-ids'
import { tabWidth } from './tab-width'

export interface EditorTab {
  id: string
  title: string
  icon: LucideIcon
}

interface EditorTabsProps {
  tabs: readonly EditorTab[]
  /** O grupo aberto. */
  active: string | null
  onSelect: (id: string) => void
  baseId: string
  /** No computador, abas ao lado do painel; no celular, botões que abrem a folha. */
  wide: boolean
}

const STEP: Partial<Record<string, number>> = { ArrowDown: 1, ArrowUp: -1 }

/** Esmaece a borda da faixa que tem mais grupos escondidos: sem isso, os que não cabem parecem não existir. */
const FADE = {
  end: '[mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)]',
  start: '[mask-image:linear-gradient(to_left,black_calc(100%-2.5rem),transparent)]',
  both: '[mask-image:linear-gradient(to_right,transparent,black_2.5rem,black_calc(100%-2.5rem),transparent)]',
} as const

/** De que lado a faixa ainda rola, e a largura dela. O primeiro aviso do ResizeObserver já dá o estado inicial. */
function useHiddenSides(strip: RefObject<HTMLDivElement | null>, enabled: boolean): { sides: keyof typeof FADE | null; width: number } {
  const [sides, setSides] = useState<keyof typeof FADE | null>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const element = strip.current
    if (!enabled || !element) return
    const update = () => {
      const start = element.scrollLeft > 1
      const end = element.scrollLeft + element.clientWidth < element.scrollWidth - 1
      setSides(start && end ? 'both' : start ? 'start' : end ? 'end' : null)
      setWidth(element.clientWidth)
    }
    const observer = new ResizeObserver(update)
    observer.observe(element)
    element.addEventListener('scroll', update, { passive: true })
    return () => {
      observer.disconnect()
      element.removeEventListener('scroll', update)
    }
  }, [strip, enabled])
  return { sides: enabled ? sides : null, width: enabled ? width : 0 }
}

/** Celular deitado: uma coluna à esquerda da prévia e da barra de baixo (a grade do EditorShell), que rola se faltar altura. */
export const SIDE = 'short:col-start-1 short:row-span-2 short:row-start-2 short:w-24 short:flex-col short:overflow-x-hidden short:overflow-y-auto short:border-t-0 short:border-r'

/** Os grupos do editor: coluna de abas no computador (setas trocam) e faixa que rola no celular. */
export function EditorTabs({ tabs, active, onSelect, baseId, wide }: EditorTabsProps) {
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const strip = useRef<HTMLDivElement>(null)
  const { sides: hidden, width } = useHiddenSides(strip, !wide)
  // A faixa tem 4 px de recuo de cada lado (px-1).
  const narrow = wide ? undefined : tabWidth(width - 8, tabs.length)

  function handleKey(event: KeyboardEvent, index: number) {
    const step = STEP[event.key]
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : step === undefined ? undefined : (index + step + tabs.length) % tabs.length
    const tab = next === undefined ? undefined : tabs[next]
    if (!tab) return
    event.preventDefault()
    onSelect(tab.id)
    buttons.current.get(tab.id)?.focus()
  }

  return (
    <div
      ref={strip}
      role={wide ? 'tablist' : 'group'}
      data-editor-bar={wide ? undefined : ''}
      aria-label="Grupos de edição"
      aria-orientation={wide ? 'vertical' : undefined}
      className={wide ? 'flex w-24 flex-col gap-1 overflow-y-auto border-r border-border bg-bg-subtle p-2' : cx('flex overflow-x-auto border-t border-border px-1 pb-[env(safe-area-inset-bottom)] [scrollbar-width:none]', SIDE, hidden && FADE[hidden])}
    >
      {tabs.map((tab, index) => {
        const selected = tab.id === active
        return (
          <button
            key={tab.id}
            ref={(element) => {
              if (element) buttons.current.set(tab.id, element)
              else buttons.current.delete(tab.id)
            }}
            id={tabId(baseId, tab.id)}
            type="button"
            {...(wide
              ? { role: 'tab', 'aria-selected': selected, 'aria-controls': panelId(baseId), tabIndex: selected ? 0 : -1, onKeyDown: (event: KeyboardEvent) => handleKey(event, index) }
              : { 'aria-haspopup': 'dialog' as const, 'aria-expanded': selected })}
            onClick={() => onSelect(tab.id)}
            style={narrow ? { minWidth: narrow } : undefined}
            className={cx(
              'pressable flex min-h-14 flex-col items-center justify-center gap-1 rounded-md px-1 py-2 text-center text-xs leading-tight font-medium focus-visible:-outline-offset-2',
              wide ? 'relative w-full' : 'min-w-18 flex-1 short:min-h-12 short:w-full short:min-w-0! short:shrink-0 short:gap-0.5 short:px-0.5 short:py-1 short:text-[11px]',
              // No computador, um traço na cor do tom marca o grupo aberto, além do fundo.
              wide && selected && 'before:absolute before:inset-y-3 before:-left-2 before:w-0.75 before:rounded-r-full before:bg-accent',
              selected ? 'bg-accent-soft text-accent forced-colors:underline' : 'text-fg-muted hover:pointer-fine:bg-surface-2 hover:pointer-fine:text-fg',
            )}
          >
            <Icon icon={tab.icon} />
            {tab.title}
          </button>
        )
      })}
    </div>
  )
}
