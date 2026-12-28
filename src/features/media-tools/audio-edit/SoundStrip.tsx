import { ArrowLeft, ArrowRight, AudioLines, Plus, Trash2 } from 'lucide-react'
import { FilePickerButton } from '../../../components/tool/FilePickerButton'
import { IconButton } from '../../../components/ui/Button'
import { cx } from '../../../components/ui/cx'
import { Icon } from '../../../components/ui/Icon'
import { formatDuration } from '../../../core/video/time'
import type { SoundFile } from './export-audio'

interface SoundStripProps {
  /** Na ordem da edição, com os que ainda estão abrindo no fim. */
  sounds: readonly SoundFile[]
  currentId: string
  onSelect: (id: string) => void
  /** Mudar a ordem: só quando os sons saem juntos, em sequência. */
  onMove?: (id: string, step: -1 | 1) => void
  onRemove: (id: string) => void
  onAdd: (files: File[]) => void
  accept: string
  canAdd: boolean
  busy: boolean
}

/** Os sons abertos, embaixo da onda: tocar mostra o som; dá para pôr mais, mudar a ordem e tirar o que está à mostra. */
export function SoundStrip({ sounds, currentId, onSelect, onMove, onRemove, onAdd, accept, canAdd, busy }: SoundStripProps) {
  const ready = sounds.filter((sound) => sound.status === 'ready')
  const index = ready.findIndex((sound) => sound.id === currentId)
  const current = ready[index]
  const many = ready.length > 1
  return (
    <div data-dock-yields="" className="flex items-center gap-2 px-2 py-1.5 lg:px-3">
      <div role="group" aria-label="Áudios abertos" className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto p-1 [scrollbar-width:none]">
        {sounds.map((sound, position) => {
          const shown = sound.id === currentId
          const opening = sound.status === 'opening'
          return (
            <button
              key={sound.id}
              type="button"
              aria-pressed={shown}
              title={sound.file.name}
              disabled={opening}
              onClick={() => onSelect(sound.id)}
              className={cx(
                'flex h-12 w-36 shrink-0 items-center gap-2 rounded-sm border px-2 text-left disabled:opacity-60',
                shown ? 'border-accent bg-accent-soft ring-2 ring-accent/40 forced-colors:outline' : 'border-border-strong bg-surface-2 hover:pointer-fine:bg-surface-hover',
              )}
            >
              <Icon icon={AudioLines} size="sm" className={shown ? 'text-accent' : 'text-fg-subtle'} />
              <span className="grid min-w-0">
                {/* O nome que se ouve começa pelo que se vê: "Mostrar 2. aula.mp3, 1:05". */}
                <span className="truncate text-caption font-medium text-fg">
                  <span className="sr-only">{opening ? 'Abrindo ' : 'Mostrar '}</span>
                  {many ? `${position + 1}. ${sound.file.name}` : sound.file.name}
                </span>
                <span className="text-[11px] text-fg-subtle tabular-nums">
                  <span className="sr-only">, </span>
                  {sound.info ? formatDuration(sound.info.duration) : 'Abrindo…'}
                </span>
              </span>
            </button>
          )
        })}
      </div>
      {onMove && current && many && (
        <div className="flex shrink-0 items-center">
          <IconButton icon={ArrowLeft} label="Mover para antes" disabled={busy || index === 0} onClick={() => onMove(current.id, -1)} />
          <IconButton icon={ArrowRight} label="Mover para depois" disabled={busy || index === ready.length - 1} onClick={() => onMove(current.id, 1)} />
        </div>
      )}
      <FilePickerButton variant="ghost" icon={Plus} accept={accept} multiple disabled={busy || !canAdd} onFiles={onAdd} className="shrink-0 px-3" aria-label="Adicionar áudios">
        <span className="max-sm:sr-only">Adicionar</span>
      </FilePickerButton>
      {current && <IconButton icon={Trash2} label={`Remover ${current.file.name}`} tooltipAlign="end" disabled={busy} onClick={() => onRemove(current.id)} className="shrink-0" />}
    </div>
  )
}
