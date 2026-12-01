import { ChevronLeft, ChevronRight, Copy, FilePlus2, GripVertical, RotateCcw, RotateCw, Trash2 } from 'lucide-react'
import { useRef, useState, type PointerEvent } from 'react'
import { Button, IconButton } from '../../components/ui/Button'
import { cx } from '../../components/ui/cx'
import { Icon } from '../../components/ui/Icon'
import { LazyPage } from '../kit/PdfPreview'
import { usePdfPages } from '../kit/usePdfPages'
import type { PdfInfo } from './common'
import { duplicateItem, insertBlank, moveItem, rotateItems, type PageItem } from './page-items'

interface PageBoardProps {
  file: File
  info: PdfInfo
  items: readonly PageItem[]
  onChange: (items: PageItem[]) => void
  busy: boolean
  /** O que dá para fazer com as páginas. */
  can: { select?: boolean; reorder?: boolean; rotate?: boolean; edit?: boolean }
  /** Como as marcadas aparecem: ficam (extrair) ou saem (excluir). */
  selection?: 'keep' | 'remove'
}

const THUMBNAIL = 320

/**
 * Páginas do PDF em miniaturas. Arrastar pela alça (mouse ou dedo) muda a ordem; os botões fazem o mesmo pelo
 * teclado. Marcar, girar, duplicar e excluir conforme a ferramenta.
 */
export function PageBoard({ file, info, items, onChange, busy, can, selection = 'keep' }: PageBoardProps) {
  const { urls, request, broken } = usePdfPages(file, THUMBNAIL)
  const [dragged, setDragged] = useState<string | null>(null)
  const board = useRef<HTMLUListElement>(null)
  const selected = new Set(items.filter((item) => item.selected).map((item) => item.id))
  const total = items.length

  const toggle = (id: string) => onChange(items.map((item) => (item.id === id ? { ...item, selected: !item.selected } : item)))
  const setAll = (value: boolean) => onChange(items.map((item) => ({ ...item, selected: value })))
  const allIds = new Set(items.map((item) => item.id))

  function startDrag(event: PointerEvent<HTMLElement>, id: string) {
    if (busy || !can.reorder || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    setDragged(id)
  }

  function drag(event: PointerEvent<HTMLElement>) {
    if (dragged === null) return
    event.preventDefault()
    const target = document.elementsFromPoint(event.clientX, event.clientY).find((element) => element instanceof HTMLElement && element.dataset.page !== undefined) as HTMLElement | undefined
    const over = target?.dataset.page
    if (over === undefined || over === dragged || !board.current?.contains(target ?? null)) return
    onChange(moveItem(items, dragged, items.findIndex((item) => item.id === over)))
  }

  const endDrag = () => setDragged(null)

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        {can.select && (
          <>
            <Button size="sm" disabled={busy} onClick={() => setAll(true)}>
              Marcar todas
            </Button>
            <Button size="sm" disabled={busy || selected.size === 0} onClick={() => setAll(false)}>
              Desmarcar
            </Button>
          </>
        )}
        {can.rotate && (
          <>
            <Button size="sm" icon={RotateCcw} disabled={busy} onClick={() => onChange(rotateItems(items, allIds, -90))}>
              Girar todas
            </Button>
            <Button size="sm" icon={RotateCw} disabled={busy} onClick={() => onChange(rotateItems(items, allIds, 90))}>
              Girar todas
            </Button>
          </>
        )}
        {can.edit && (
          <Button size="sm" icon={FilePlus2} disabled={busy} onClick={() => onChange(insertBlank(items, null))}>
            Página em branco
          </Button>
        )}
      </div>

      <ul ref={board} aria-label="Páginas" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {items.map((item, index) => {
          const box = info.pages[item.page] ?? info.pages[0]
          const ratio = box ? box.width / box.height : 0.707
          const turned = item.rotation % 180 !== 0
          const name = item.page < 0 ? 'em branco' : `${item.page + 1}`
          const leaving = selection === 'remove' && item.selected
          return (
            <li
              key={item.id}
              data-page={item.id}
              className={cx(
                'grid content-between gap-2 rounded-lg border bg-surface-1 p-2 transition-colors duration-(--dur-1)',
                item.selected ? (leaving ? 'border-danger' : 'border-accent') : 'border-border',
                dragged === item.id && 'opacity-60 ring-2 ring-accent',
              )}
            >
              <button
                type="button"
                disabled={busy || !can.select}
                aria-pressed={can.select ? item.selected : undefined}
                aria-label={can.select ? `Página ${name}` : undefined}
                onClick={() => toggle(item.id)}
                className="relative grid aspect-square place-items-center overflow-hidden rounded-md bg-bg p-2"
              >
                <div className={cx('grid place-items-center transition-transform duration-(--dur-2)', leaving && 'opacity-40')} style={{ rotate: `${item.rotation}deg`, width: turned ? `${Math.min(1, 1 / Math.max(ratio, 1 / ratio)) * 100}%` : ratio >= 1 ? '100%' : `${ratio * 100}%` }}>
                  <LazyPage ratio={ratio} url={item.page < 0 ? undefined : urls.get(item.page + 1)} alt="" broken={broken.has(item.page + 1)} onVisible={() => item.page >= 0 && request(item.page + 1)} className="w-full rounded-sm" />
                </div>
              </button>
              <div className="flex min-h-9 items-center justify-between gap-1">
                <span className="flex items-center gap-1 text-caption text-fg-muted tabular-nums">
                  {can.reorder && (
                    <span
                      onPointerDown={(event) => startDrag(event, item.id)}
                      onPointerMove={drag}
                      onPointerUp={endDrag}
                      onPointerCancel={endDrag}
                      aria-hidden="true"
                      className="grid size-9 cursor-grab touch-none place-items-center rounded-sm text-fg-subtle hover:text-fg active:cursor-grabbing"
                    >
                      <Icon icon={GripVertical} size="sm" />
                    </span>
                  )}
                  {item.page < 0 ? 'Em branco' : `Página ${item.page + 1}`}
                </span>
                {can.rotate && !can.edit && (
                  <span className="flex">
                    <IconButton icon={RotateCcw} size="sm" label={`Girar a página ${name} para a esquerda`} tooltipAlign="end" disabled={busy} onClick={() => onChange(rotateItems(items, new Set([item.id]), -90))} />
                    <IconButton icon={RotateCw} size="sm" label={`Girar a página ${name} para a direita`} tooltipAlign="end" disabled={busy} onClick={() => onChange(rotateItems(items, new Set([item.id]), 90))} />
                  </span>
                )}
              </div>
              {can.edit && (
                <div className="flex flex-wrap justify-between">
                  <IconButton icon={ChevronLeft} size="sm" label={`Mover a página ${name} para trás`} tooltipAlign="start" disabled={busy || index === 0} onClick={() => onChange(moveItem(items, item.id, index - 1))} />
                  <IconButton icon={ChevronRight} size="sm" label={`Mover a página ${name} para a frente`} disabled={busy || index === total - 1} onClick={() => onChange(moveItem(items, item.id, index + 1))} />
                  <IconButton icon={RotateCw} size="sm" label={`Girar a página ${name}`} disabled={busy} onClick={() => onChange(rotateItems(items, new Set([item.id]), 90))} />
                  <IconButton icon={Copy} size="sm" label={`Duplicar a página ${name}`} disabled={busy} onClick={() => onChange(duplicateItem(items, item.id))} />
                  <IconButton icon={Trash2} size="sm" label={`Excluir a página ${name}`} tooltipAlign="end" disabled={busy || total === 1} onClick={() => onChange(items.filter((other) => other.id !== item.id))} />
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
