import { Check, CircleAlert, Image as ImageIcon, ImageOff, Info, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Badge } from '../ui/Badge'
import { MetaChips, type MetaItem } from '../ui/MetaChips'
import { cx } from '../ui/cx'
import { Icon } from '../ui/Icon'
import { ProgressBar } from '../ui/ProgressBar'
import { Shutter } from '../ui/Shutter'

export type FileItemState = 'pending' | 'ready' | 'queued' | 'processing' | 'done' | 'error'

export type MessageTone = 'error' | 'warning' | 'info'

const MESSAGE_STYLES: Record<MessageTone, { icon: LucideIcon; color: string }> = {
  error: { icon: CircleAlert, color: 'text-danger' },
  warning: { icon: TriangleAlert, color: 'text-warning' },
  info: { icon: Info, color: 'text-fg-muted' },
}

interface FileListItemProps {
  name: string
  /** Linha técnica já formatada ("PNG · 3024 × 4032 · 8,6 MB"). */
  meta?: string
  /** Os mesmos dados separados, mostrados em pílulas com algarismos tabulares (no lugar da linha). */
  metaItems?: readonly MetaItem[]
  thumbnailUrl?: string
  state: FileItemState
  /** Texto curto do estado, como "Na fila" ou o tamanho do resultado. */
  statusLabel?: string
  message?: string
  messageTone?: MessageTone
  /** Nome da barra de progresso para leitor de tela, com o verbo da ferramenta ("Comprimindo foto.jpg"). */
  progressLabel?: string
  /** Sem a barra do item: um arquivo só, cujo progresso já aparece na ação principal (um progresso só na tela). */
  hideProgress?: boolean
  actions?: ReactNode
  /** Desligue quando uma prévia grande do mesmo arquivo já aparece acima. */
  showThumbnail?: boolean
  /** Com várias imagens: a miniatura vira o botão "Mostrar", que leva a imagem para a prévia grande. */
  onShow?: () => void
  /** Esta é a imagem da prévia grande. */
  shown?: boolean
}

function StatusBadge({ state, label }: { state: FileItemState; label: string }) {
  return (
    <Badge variant={state === 'done' ? 'success' : 'neutral'} icon={state === 'done' ? Check : undefined}>
      {label}
    </Badge>
  )
}

function Thumbnail({ url, state }: { url?: string; state: FileItemState }) {
  if (url) return <img src={url} alt="" decoding="async" className="size-full object-contain" />
  if (state === 'pending') return <Shutter className="delayed-in size-5" />
  return <Icon icon={state === 'error' ? ImageOff : ImageIcon} />
}

/**
 * Um arquivo numa lista de ferramenta. A miniatura é decorativa (alt vazio): o nome está ao lado.
 * Use dentro de uma lista: `<ul className="grid gap-px overflow-hidden rounded-lg border bg-border">`.
 */
export function FileListItem({
  name,
  meta,
  metaItems,
  thumbnailUrl,
  state,
  statusLabel,
  message,
  messageTone = 'error',
  progressLabel = `Processando ${name}`,
  hideProgress = false,
  actions,
  showThumbnail = true,
  onShow,
  shown = false,
}: FileListItemProps) {
  return (
    <li
      className={cx(
        'grid items-center gap-3 bg-surface-1 px-4 py-3',
        showThumbnail ? 'grid-cols-[3rem_minmax(0,1fr)_auto]' : 'grid-cols-[minmax(0,1fr)_auto]',
      )}
    >
      {showThumbnail &&
        (onShow ? (
          <button
            type="button"
            aria-label={`Mostrar ${name}`}
            aria-pressed={shown}
            onClick={onShow}
            className="grid size-12 place-items-center overflow-hidden rounded-sm bg-checker text-fg-subtle ring-offset-2 ring-offset-surface-1 transition-shadow aria-pressed:ring-2 aria-pressed:ring-accent"
          >
            <Thumbnail url={thumbnailUrl} state={state} />
          </button>
        ) : (
          <span className="grid size-12 place-items-center overflow-hidden rounded-sm bg-checker text-fg-subtle">
            <Thumbnail url={thumbnailUrl} state={state} />
          </span>
        ))}
      <div className="grid min-w-0 gap-1">
        <p className="truncate text-sm font-medium text-fg" title={name}>
          {name}
        </p>
        {metaItems ? (
          <MetaChips items={metaItems} className="mt-1" />
        ) : (
          meta && <p className="truncate text-xs text-fg-muted tabular-nums">{meta}</p>
        )}
        {/* Em telas estreitas o estado fica sob o nome, para não espremê-lo. A visibilidade fica num
            invólucro: no próprio Badge, `hidden` disputaria com o `inline-flex` dele. */}
        {statusLabel && (
          <span className="justify-self-start sm:hidden">
            <StatusBadge state={state} label={statusLabel} />
          </span>
        )}
        {state === 'processing' && !hideProgress && <ProgressBar label={progressLabel} hideLabel />}
        {message && (
          <p className={cx('flex gap-1.5 text-xs', MESSAGE_STYLES[messageTone].color)}>
            <Icon icon={MESSAGE_STYLES[messageTone].icon} size="sm" className="mt-px size-3.5" />
            <span>{message}</span>
          </p>
        )}
      </div>
      <div className="flex items-center gap-1">
        {statusLabel && (
          <span className="hidden sm:block">
            <StatusBadge state={state} label={statusLabel} />
          </span>
        )}
        {actions}
      </div>
    </li>
  )
}
