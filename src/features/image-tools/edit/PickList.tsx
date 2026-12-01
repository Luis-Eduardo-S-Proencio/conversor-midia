import { Trash2 } from 'lucide-react'
import { IconButton } from '../../../components/ui/Button'

interface PickListProps {
  label: string
  items: ReadonlyArray<{ id: string; name: string }>
  selectedId: string | null
  onSelect: (id: string | null) => void
  onRemove: (id: string) => void
}

/** O que há sobre a foto, para escolher e apagar sem precisar acertar o toque na imagem. */
export function PickList({ label, items, selectedId, onSelect, onRemove }: PickListProps) {
  if (items.length === 0) return null
  return (
    <ul aria-label={label} className="grid max-h-56 gap-px overflow-y-auto rounded-md border border-border bg-border">
      {items.map(({ id, name }) => (
        <li key={id} className="flex items-center bg-surface-2 pr-1">
          <button
            type="button"
            aria-pressed={id === selectedId}
            onClick={() => onSelect(id === selectedId ? null : id)}
            className="min-h-11 min-w-0 flex-1 truncate px-3 text-left text-sm text-fg-muted focus-visible:-outline-offset-2 aria-pressed:font-semibold aria-pressed:text-accent"
          >
            {name}
          </button>
          <IconButton icon={Trash2} label={`Excluir ${name}`} tooltipAlign="end" onClick={() => onRemove(id)} />
        </li>
      ))}
    </ul>
  )
}
