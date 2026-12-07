import { ChevronLeft, ChevronRight, Copy, FilePlus2, GripVertical, RotateCcw, RotateCw, Trash2 } from 'lucide-react'
import { useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Button, IconButton } from '../../../components/ui/Button'
import { cx } from '../../../components/ui/cx'
import { Icon } from '../../../components/ui/Icon'
import { appendBlank, duplicateItem, moveItem, rotateItems, type BoardItem } from '../../../core/pdf/organize'
import { LazyPage } from '../../kit/PdfPreview'
import type { KitFile } from '../../kit/types'
import type { PdfInfo } from '../common'
import { usePdfThumbnails } from './usePdfThumbnails'

export interface BoardAbilities {
  select?: boolean
  reorder?: boolean
  rotate?: boolean
  edit?: boolean
}

interface PageBoardProps {
  files: ReadonlyArray<KitFile<PdfInfo>>
  items: readonly BoardItem[]
  onChange: (items: BoardItem[]) => void
  busy: boolean
  /** O que dá para fazer com as páginas. */
  can: BoardAbilities
  /** Como as marcadas aparecem: ficam (extrair) ou saem (excluir). */
  selection?: 'keep' | 'remove'
}

const THUMBNAIL = 320
const A4 = { width: 595, height: 842 }

const FRAME = 'relative grid aspect-square place-items-center overflow-hidden rounded-md bg-bg p-2'

interface PageFrameProps {
  /** Marcar a página tocando nela; `null` onde as páginas não se marcam. */
  select: { name: string; selected: boolean; disabled: boolean; onToggle: () => void } | null
  children: ReactNode
}

function PageFrame({ select, children }: PageFrameProps) {
  if (!select) return <div className={FRAME}>{children}</div>
  return (
    <button type="button" disabled={select.disabled} aria-pressed={select.selected} aria-label={`Página ${select.name}`} onClick={select.onToggle} className={FRAME}>
      {children}
    </button>
  )
}

/**
 * Páginas de um ou mais PDFs em miniaturas. Arrastar pela alça (mouse ou dedo) muda a ordem; os botões fazem o
 * mesmo pelo teclado. Marcar, girar, duplicar e excluir conforme o modo.
 */
export function PageBoard({ files, items, onChange, busy, can, selection = 'keep' }: PageBoardProps) {
  const { urlOf, request, isBroken } = usePdfThumbnails(files, THUMBNAIL)
  const [dragged, setDragged] = useState<string | null>(null)
  const board = useRef<HTMLUListElement>(null)
  const selected = items.filter((item) => item.selected).length
  const total = items.length
  const many = files.length > 1
  const fileOf = new Map(files.map((item) => [item.id, item]))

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
            <Button size="sm" disabled={busy || selected === 0} onClick={() => setAll(false)}>
              Desmarcar
            </Button>
          </>
        )}
        {can.rotate && (
          <>
            <Button size="sm" icon={RotateCcw} disabled={busy} onClick={() => onChange(rotateItems(items, allIds, -90))}>
              Girar todas à esquerda
            </Button>
            <Button size="sm" icon={RotateCw} disabled={busy} onClick={() => onChange(rotateItems(items, allIds, 90))}>
              Girar todas à direita
            </Button>
          </>
        )}
        {can.edit && (
          <Button size="sm" icon={FilePlus2} disabled={busy} onClick={() => onChange(appendBlank(items))}>
            Página em branco
          </Button>
        )}
      </div>

      <ul ref={board} aria-label="Páginas" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {items.map((item, index) => {
          const source = fileOf.get(item.fileId)
          const pages = source?.info?.pages ?? []
          const box = pages[item.page] ?? pages[0] ?? A4
          const ratio = box.width / box.height
          const turned = item.rotation % 180 !== 0
          const blank = item.page < 0
          const name = blank ? 'em branco' : many && source ? `${item.page + 1} de ${source.file.name}` : `${item.page + 1}`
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
              {/* Onde não se marca página (organizar, dividir), a miniatura é só a imagem: um botão sem ação não ajuda o leitor de tela. */}
              <PageFrame select={can.select ? { name, selected: item.selected, disabled: busy, onToggle: () => toggle(item.id) } : null}>
                <div className={cx('grid place-items-center transition-transform duration-(--dur-2)', leaving && 'opacity-40')} style={{ rotate: `${item.rotation}deg`, width: turned ? `${Math.min(1, 1 / Math.max(ratio, 1 / ratio)) * 100}%` : ratio >= 1 ? '100%' : `${ratio * 100}%` }}>
                  <LazyPage ratio={ratio} url={blank ? undefined : urlOf(item.fileId, item.page)} alt="" broken={!blank && isBroken(item.fileId, item.page)} onVisible={() => !blank && request(item.fileId, item.page)} className="w-full rounded-sm" />
                </div>
              </PageFrame>
              <div className="flex min-h-9 items-center justify-between gap-1">
                <span className="flex min-w-0 items-center gap-1 text-caption text-fg-muted tabular-nums">
                  {can.reorder && (
                    <span
                      onPointerDown={(event) => startDrag(event, item.id)}
                      onPointerMove={drag}
                      onPointerUp={endDrag}
                      onPointerCancel={endDrag}
                      aria-hidden="true"
                      className="grid size-9 shrink-0 cursor-grab touch-none place-items-center rounded-sm text-fg-subtle hover:text-fg active:cursor-grabbing"
                    >
                      <Icon icon={GripVertical} size="sm" />
                    </span>
                  )}
                  <span className="truncate" title={many && source ? source.file.name : undefined}>
                    {blank ? 'Em branco' : `Página ${item.page + 1}`}
                    {many && source && !blank && <span className="sr-only">{` de ${source.file.name}`}</span>}
                  </span>
                </span>
                {can.rotate && !can.edit && (
                  <span className="flex">
                    <IconButton icon={RotateCcw} size="sm" label={`Girar a página ${name} para a esquerda`} tooltipAlign="end" disabled={busy} onClick={() => onChange(rotateItems(items, new Set([item.id]), -90))} />
                    <IconButton icon={RotateCw} size="sm" label={`Girar a página ${name} para a direita`} tooltipAlign="end" disabled={busy} onClick={() => onChange(rotateItems(items, new Set([item.id]), 90))} />
                  </span>
                )}
              </div>
              {many && source && !blank && (
                <p aria-hidden="true" className="-mt-1 truncate px-1 text-caption font-normal text-fg-subtle">
                  {source.file.name}
                </p>
              )}
              {can.edit && (
                // Os cinco numa linha só, em partes iguais: quebrando, ficavam 3 + 2 (ou a lixeira sozinha). Cada um fica com
                // menos de 44 px de largura no celular, mas com a altura toda e mais de 24 px (WCAG 2.5.8).
                <div className="grid grid-cols-5 gap-0.5">
                  <IconButton icon={ChevronLeft} size="sm" className="w-full!" label={`Mover a página ${name} para trás`} tooltipAlign="start" disabled={busy || index === 0} onClick={() => onChange(moveItem(items, item.id, index - 1))} />
                  <IconButton icon={ChevronRight} size="sm" className="w-full!" label={`Mover a página ${name} para a frente`} disabled={busy || index === total - 1} onClick={() => onChange(moveItem(items, item.id, index + 1))} />
                  <IconButton icon={RotateCw} size="sm" className="w-full!" label={`Girar a página ${name}`} disabled={busy} onClick={() => onChange(rotateItems(items, new Set([item.id]), 90))} />
                  <IconButton icon={Copy} size="sm" className="w-full!" label={`Duplicar a página ${name}`} disabled={busy} onClick={() => onChange(duplicateItem(items, item.id))} />
                  <IconButton icon={Trash2} size="sm" className="w-full!" label={`Excluir a página ${name}`} tooltipAlign="end" disabled={busy || total === 1} onClick={() => onChange(items.filter((other) => other.id !== item.id))} />
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
