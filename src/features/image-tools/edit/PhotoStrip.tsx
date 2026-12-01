import { ImageIcon, ImagePlus, Trash2 } from 'lucide-react'
import { FilePickerButton } from '../../../components/tool/FilePickerButton'
import { IconButton } from '../../../components/ui/Button'
import { cx } from '../../../components/ui/cx'
import { Icon } from '../../../components/ui/Icon'
import type { KitFile } from '../../kit/types'

interface PhotoStripProps {
  photos: ReadonlyArray<KitFile<unknown>>
  currentId: string
  onSelect: (id: string) => void
  onRemove: (id: string) => void
  onAdd: (files: File[]) => void
  accept: string
  /** Ainda cabem fotos. */
  canAdd: boolean
  busy: boolean
}

/** As fotos abertas, embaixo da prévia: tocar mostra a foto; dá para pôr mais e tirar a que está à mostra. */
export function PhotoStrip({ photos, currentId, onSelect, onRemove, onAdd, accept, canAdd, busy }: PhotoStripProps) {
  const current = photos.find((photo) => photo.id === currentId)
  return (
    <div className="flex items-center gap-2 px-2 py-1.5 lg:px-3">
      <div role="group" aria-label="Fotos abertas" className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto p-1 [scrollbar-width:none]">
        {photos.map((photo) => {
          const shown = photo.id === currentId
          const opening = photo.status === 'opening'
          return (
            <button
              key={photo.id}
              type="button"
              aria-pressed={shown}
              aria-label={opening ? `Abrindo ${photo.file.name}` : `Mostrar ${photo.file.name}`}
              title={photo.file.name}
              disabled={opening}
              onClick={() => onSelect(photo.id)}
              className={cx('grid size-12 shrink-0 place-items-center overflow-hidden rounded-sm border bg-checker disabled:animate-none', shown ? 'border-accent ring-2 ring-accent/40 forced-colors:outline' : 'border-border-strong opacity-80 hover:pointer-fine:opacity-100')}
            >
              {photo.thumbnailUrl ? <img src={photo.thumbnailUrl} alt="" draggable={false} className="size-full object-cover" /> : <Icon icon={ImageIcon} className="text-fg-subtle" />}
            </button>
          )
        })}
      </div>
      <FilePickerButton variant="ghost" icon={ImagePlus} accept={accept} disabled={busy || !canAdd} onFiles={onAdd} className="shrink-0 px-3" aria-label="Adicionar fotos">
        <span className="max-sm:sr-only">Adicionar</span>
      </FilePickerButton>
      {current && <IconButton icon={Trash2} label={`Remover ${current.file.name}`} tooltipAlign="end" disabled={busy} onClick={() => onRemove(current.id)} className="shrink-0" />}
    </div>
  )
}
