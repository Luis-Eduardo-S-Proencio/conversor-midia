import type { LucideIcon } from 'lucide-react'
import { useRef, type KeyboardEvent } from 'react'
import { cx } from '../../components/ui/cx'
import { Icon } from '../../components/ui/Icon'
import { panelId, tabId } from './panel-ids'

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

/** Os grupos do editor: coluna de abas no computador (setas trocam) e faixa que rola no celular. */
export function EditorTabs({ tabs, active, onSelect, baseId, wide }: EditorTabsProps) {
  const buttons = useRef(new Map<string, HTMLButtonElement>())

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
      role={wide ? 'tablist' : 'group'}
      aria-label="Grupos de edição"
      aria-orientation={wide ? 'vertical' : undefined}
      className={wide ? 'flex w-24 flex-col gap-1 overflow-y-auto border-r border-border p-2' : 'flex overflow-x-auto border-t border-border px-1 pb-[env(safe-area-inset-bottom)] [scrollbar-width:none]'}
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
            className={cx(
              'pressable flex min-h-14 flex-col items-center justify-center gap-1 rounded-md px-1 py-2 text-center text-xs leading-tight font-medium focus-visible:-outline-offset-2',
              wide ? 'w-full' : 'min-w-18 flex-1',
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
