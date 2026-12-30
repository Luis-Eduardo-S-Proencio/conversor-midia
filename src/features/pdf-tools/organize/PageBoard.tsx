import { ArrowLeftToLine, ArrowRightToLine, ChevronLeft, ChevronRight, Copy, FilePlus2, GripVertical, RefreshCw, RotateCcw, RotateCw, Trash2 } from 'lucide-react'
import { useId, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Button, IconButton } from '../../../components/ui/Button'
import { cx } from '../../../components/ui/cx'
import { Icon } from '../../../components/ui/Icon'
import { appendBlank, duplicateItems, moveItem, moveItems, removeItems, rotateItems, sendItems, type BoardItem, type SplitSection } from '../../../core/pdf/organize'
import { positionsText } from '../../../core/pdf/page-ranges'
import { LazyPage } from '../../kit/PdfPreview'
import type { KitFile } from '../../kit/types'
import { pagesLabel, type PdfInfo } from '../common'
import { usePdfThumbnails } from './usePdfThumbnails'

export interface BoardAbilities {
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
  /** Para que servem as marcadas: ficam (extrair), saem (excluir) ou recebem as ações do alto do quadro (as outras). */
  selection: 'keep' | 'remove' | 'act'
  /** Dividir: o arquivo de cada página, com o nome que ele vai ter. */
  sections?: ReadonlyArray<SplitSection & { name?: string }>
}

const THUMBNAIL = 320
const A4 = { width: 595, height: 842 }

const GRID = 'grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4'
const FRAME = 'relative grid aspect-square place-items-center overflow-hidden rounded-md bg-bg p-2'

/** Marcar a página tocando nela. */
function PageFrame({ name, selected, disabled, onToggle, children }: { name: string; selected: boolean; disabled: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <button type="button" disabled={disabled} aria-pressed={selected} aria-label={`Página ${name}`} onClick={onToggle} className={FRAME}>
      {children}
    </button>
  )
}

/**
 * Páginas de um ou mais PDFs em miniaturas. Arrastar pela alça (mouse ou dedo) muda a ordem, com as marcadas juntas; os
 * botões fazem o mesmo pelo teclado. Tocar marca a página: as ações do alto valem para as marcadas ou, sem nenhuma,
 * para todas. Ao dividir, as páginas aparecem já separadas, um grupo para cada arquivo.
 */
export function PageBoard({ files, items, onChange, busy, can, selection, sections }: PageBoardProps) {
  const { urlOf, request, isBroken } = usePdfThumbnails(files, THUMBNAIL)
  const [dragged, setDragged] = useState<string | null>(null)
  const board = useRef<HTMLDivElement>(null)
  const baseId = useId()
  const marked = new Set(items.filter((item) => item.selected).map((item) => item.id))
  const total = items.length
  const many = files.length > 1
  const fileOf = new Map(files.map((item) => [item.id, item]))
  const positionOf = new Map(items.map((item, index) => [item.id, index]))

  const toggle = (id: string) => onChange(items.map((item) => (item.id === id ? { ...item, selected: !item.selected } : item)))
  const setAll = (value: boolean) => onChange(items.map((item) => ({ ...item, selected: value })))
  // As ações do alto: nas marcadas ou, sem nenhuma, em todas.
  const some = selection === 'act' && marked.size > 0
  const targets = some ? marked : new Set(items.map((item) => item.id))
  const which = some ? 'marcadas' : 'todas'
  const moving = dragged !== null && marked.has(dragged) ? marked : new Set(dragged === null ? [] : [dragged])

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
    if (over === undefined || moving.has(over) || !board.current?.contains(target ?? null)) return
    onChange(moveItems(items, moving, over))
  }

  const endDrag = () => setDragged(null)

  function card(item: BoardItem, key: string, badge?: string) {
    const index = positionOf.get(item.id) ?? 0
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
        key={key}
        data-page={item.id}
        className={cx(
          'grid content-between gap-2 rounded-lg border bg-surface-1 p-2 transition-colors duration-(--dur-1)',
          item.selected ? (leaving ? 'border-danger' : 'border-accent') : 'border-border',
          moving.has(item.id) && 'opacity-60 ring-2 ring-accent',
        )}
      >
        <PageFrame name={name} selected={item.selected} disabled={busy} onToggle={() => toggle(item.id)}>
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
        {badge && <p className="-mt-1 truncate px-1 text-caption font-semibold text-fg tabular-nums">{badge}</p>}
        {many && source && !blank && (
          <p aria-hidden="true" className="-mt-1 truncate px-1 text-caption font-normal text-fg-subtle">
            {source.file.name}
          </p>
        )}
        {can.edit && (
          // Os cinco numa linha só, em partes iguais: quebrando, ficavam 3 + 2 (ou a lixeira sozinha). Cada um fica com
          // menos de 44 px de largura no celular, mas com a altura toda e mais de 24 px (WCAG 2.5.8): em 320 px, a linha ocupa também a margem de dentro do cartão.
          <div className="grid grid-cols-5 gap-0.5 max-[22rem]:-mx-1.5">
            <IconButton icon={ChevronLeft} size="sm" className="w-full!" label={`Mover a página ${name} para trás`} tooltipAlign="start" disabled={busy || index === 0} onClick={() => onChange(moveItem(items, item.id, index - 1))} />
            <IconButton icon={ChevronRight} size="sm" className="w-full!" label={`Mover a página ${name} para a frente`} disabled={busy || index === total - 1} onClick={() => onChange(moveItem(items, item.id, index + 1))} />
            <IconButton icon={RotateCw} size="sm" className="w-full!" label={`Girar a página ${name}`} disabled={busy} onClick={() => onChange(rotateItems(items, new Set([item.id]), 90))} />
            <IconButton icon={Copy} size="sm" className="w-full!" label={`Duplicar a página ${name}`} disabled={busy} onClick={() => onChange(duplicateItems(items, new Set([item.id])))} />
            <IconButton icon={Trash2} size="sm" className="w-full!" label={`Excluir a página ${name}`} tooltipAlign="end" disabled={busy || total === 1} onClick={() => onChange(removeItems(items, new Set([item.id])))} />
          </div>
        )}
      </li>
    )
  }

  // Uma página por arquivo: um título para cada cartão encheria a tela; o número do arquivo vai no próprio cartão.
  const single = sections?.every(({ positions, file }) => file === undefined || positions.length === 1) === true && sections.length > 1
  const fileAt = new Map(single ? sections?.flatMap(({ positions, file }) => positions.map((position) => [position, file] as const)) : [])

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={busy || marked.size === total} onClick={() => setAll(true)}>
          Marcar todas
        </Button>
        <Button size="sm" disabled={busy || marked.size === 0} onClick={() => setAll(false)}>
          Desmarcar
        </Button>
        {can.rotate && (
          <>
            <Button size="sm" icon={RotateCcw} disabled={busy} onClick={() => onChange(rotateItems(items, targets, -90))}>
              {`Girar ${which} à esquerda`}
            </Button>
            <Button size="sm" icon={RotateCw} disabled={busy} onClick={() => onChange(rotateItems(items, targets, 90))}>
              {`Girar ${which} à direita`}
            </Button>
            <Button size="sm" icon={RefreshCw} disabled={busy} onClick={() => onChange(rotateItems(items, targets, 180))}>
              {`Girar ${which} 180°`}
            </Button>
          </>
        )}
        {can.edit && some && (
          <>
            <Button size="sm" icon={ArrowLeftToLine} disabled={busy || marked.size === total} onClick={() => onChange(sendItems(items, marked, 'start'))}>
              Mover para o início
            </Button>
            <Button size="sm" icon={ArrowRightToLine} disabled={busy || marked.size === total} onClick={() => onChange(sendItems(items, marked, 'end'))}>
              Mover para o fim
            </Button>
            <Button size="sm" icon={Copy} disabled={busy} onClick={() => onChange(duplicateItems(items, marked))}>
              Duplicar marcadas
            </Button>
            <Button size="sm" icon={Trash2} disabled={busy || marked.size === total} onClick={() => onChange(removeItems(items, marked))}>
              Excluir marcadas
            </Button>
          </>
        )}
        {can.edit && (
          <Button size="sm" icon={FilePlus2} disabled={busy} onClick={() => onChange(appendBlank(items))}>
            Página em branco
          </Button>
        )}
      </div>
      <p aria-live="polite" className="text-caption text-fg-muted tabular-nums">
        {marked.size > 0 ? `${pagesLabel(marked.size)} ${marked.size === 1 ? 'marcada' : 'marcadas'} de ${total}` : `${pagesLabel(total)}. ${selection === 'act' ? 'Toque nas páginas para marcar várias e mudar todas de uma vez.' : 'Toque nas páginas para marcar.'}`}
      </p>

      <div ref={board} className="grid gap-5">
        {!sections || single ? (
          <ul aria-label="Páginas" className={GRID}>
            {items.map((item, index) => card(item, item.id, single ? (fileAt.get(index + 1) === undefined ? 'Não será salva' : `Arquivo ${fileAt.get(index + 1)}`) : undefined))}
          </ul>
        ) : (
          sections.map(({ positions, file, name }, section) => (
            <section key={file ?? 'fora'} aria-labelledby={`${baseId}-${section}`} className={cx('grid gap-3 rounded-xl border p-3', file === undefined ? 'border-dashed border-border-strong' : 'border-border bg-bg')}>
              <div className="grid gap-0.5">
                <h3 id={`${baseId}-${section}`} className="text-label font-semibold text-fg tabular-nums">
                  {file === undefined ? `Fora da divisão: ${positionsText(positions)}` : `Arquivo ${file}: ${positionsText(positions)}`}
                </h3>
                <p className="truncate text-caption text-fg-subtle">{file === undefined ? 'Estas páginas não serão salvas.' : name}</p>
              </div>
              <ul aria-label={file === undefined ? 'Páginas fora da divisão' : `Páginas do arquivo ${file}`} className={GRID}>
                {positions.flatMap((position, at) => {
                  const item = items[position - 1]
                  return item ? [card(item, `${section}:${at}:${item.id}`)] : []
                })}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  )
}
