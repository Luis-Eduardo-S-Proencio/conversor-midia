import { Trash2 } from 'lucide-react'
import type { MouseEvent } from 'react'
import { IconButton } from '../ui/Button'
import { DockOption } from '../ui/dock'

interface PickListProps {
  label: string
  items: ReadonlyArray<{ id: string; name: string }>
  selectedId: string | null
  /** Todos os escolhidos, quando dá para escolher vários (o principal incluído). */
  selectedIds?: readonly string[]
  onSelect: (id: string | null) => void
  /** Põe ou tira da escolha sem desfazer a dos outros: com "toggling", Shift, Ctrl ou ⌘. */
  onToggle?: (id: string) => void
  toggling?: boolean
  onRemove: (id: string) => void
}

/** O que há sobre a foto ou a página, para escolher e apagar sem precisar acertar o toque na prévia. */
export function PickList({ label, items, selectedId, selectedIds = selectedId === null ? [] : [selectedId], onSelect, onToggle, toggling = false, onRemove }: PickListProps) {
  if (items.length === 0) return null
  function pick(id: string, event: MouseEvent) {
    if (onToggle && (toggling || event.shiftKey || event.ctrlKey || event.metaKey)) return onToggle(id)
    // Tocar no único escolhido tira a escolha; num dos vários, fica só ele.
    onSelect(selectedIds.length === 1 && selectedIds[0] === id ? null : id)
  }
  return (
    <DockOption label={label}>
      <ul aria-label={label} className="grid max-h-56 gap-px overflow-y-auto rounded-md border border-border bg-border">
        {items.map(({ id, name }) => (
          <li key={id} className="flex items-center bg-surface-2 pr-1">
            <button
              type="button"
              aria-pressed={selectedIds.includes(id)}
              onClick={(event) => pick(id, event)}
              className="min-h-11 min-w-0 flex-1 truncate px-3 text-left text-sm text-fg-muted focus-visible:-outline-offset-2 aria-pressed:font-semibold aria-pressed:text-accent"
            >
              {name}
            </button>
            <IconButton icon={Trash2} label={`Excluir ${name}`} tooltipAlign="end" onClick={() => onRemove(id)} />
          </li>
        ))}
      </ul>
    </DockOption>
  )
}
