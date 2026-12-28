import { RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { FilePickerButton } from '../../../components/tool/FilePickerButton'
import { cx } from '../../../components/ui/cx'
import { pageSize, type EditPage } from '../../../core/pdf/edit'
import type { Size } from '../../../core/pdf/stamps'
import { LazyPage } from '../../kit/PdfPreview'
import type { PdfThumbnails } from '../organize/usePdfThumbnails'

interface PageStripProps {
  pages: readonly EditPage[]
  sources: readonly Size[]
  /** O PDF aberto, para as miniaturas. */
  fileId: string
  thumbnails: PdfThumbnails
  currentId: string
  onSelect: (id: string) => void
  /** Arrastar com o mouse muda a ordem; no toque, a faixa rola (os botões do grupo Páginas fazem o mesmo). */
  onMove: (id: string, to: number) => void
  onReplace: (files: File[]) => void
  accept: string
  busy: boolean
}

/** Um arrasto só começa depois de andar isto (px da tela): antes, é um toque. */
const DRAG_THRESHOLD = 6

/** As páginas do resultado, embaixo da prévia: tocar mostra a página. */
export function PageStrip({ pages, sources, fileId, thumbnails, currentId, onSelect, onMove, onReplace, accept, busy }: PageStripProps) {
  const list = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: string; x: number; moved: boolean } | null>(null)
  // Soltar o mouse depois de arrastar também dispara o clique: esse não mostra a página.
  const dragEnded = useRef(false)
  const [dragged, setDragged] = useState<string | null>(null)

  // A página à mostra fica à vista na faixa.
  useEffect(() => {
    list.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [currentId])

  function handleDown(event: PointerEvent<HTMLButtonElement>, id: string) {
    if (busy || event.pointerType !== 'mouse' || event.button !== 0) return
    drag.current = { id, x: event.clientX, moved: false }
  }

  function handleMove(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current
    if (!current) return
    if (!current.moved) {
      if (Math.abs(event.clientX - current.x) < DRAG_THRESHOLD) return
      current.moved = true
      event.currentTarget.setPointerCapture(event.pointerId)
      setDragged(current.id)
    }
    const over = document.elementsFromPoint(event.clientX, event.clientY).find((element) => element instanceof HTMLElement && element.dataset.pageId !== undefined) as HTMLElement | undefined
    const target = over?.dataset.pageId
    if (target && target !== current.id) onMove(current.id, pages.findIndex((page) => page.id === target))
  }

  function handleUp() {
    dragEnded.current = drag.current?.moved === true
    drag.current = null
    setDragged(null)
  }

  return (
    <div data-dock-yields="" className="flex items-center gap-2 px-2 py-1.5 lg:px-3">
      <div ref={list} role="group" aria-label="Páginas do PDF" className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto p-1 [scrollbar-width:none]">
        {pages.map((page, index) => {
          const shown = page.id === currentId
          const box = pageSize({ ...page, rotation: 0 }, sources)
          const turned = page.rotation % 180 !== 0
          const ratio = box.width / box.height
          const blank = page.source < 0
          return (
            <button
              key={page.id}
              type="button"
              data-page-id={page.id}
              aria-pressed={shown}
              aria-label={`Mostrar a página ${index + 1}${blank ? ', em branco' : ''}`}
              onClick={() => {
                if (dragEnded.current) dragEnded.current = false
                else onSelect(page.id)
              }}
              onPointerDown={(event) => handleDown(event, page.id)}
              onPointerMove={handleMove}
              onPointerUp={handleUp}
              onPointerCancel={() => {
                drag.current = null
                setDragged(null)
              }}
              className={cx(
                'relative grid h-14 w-12 shrink-0 place-items-center overflow-hidden rounded-sm border bg-bg',
                shown ? 'border-accent ring-2 ring-accent/40 forced-colors:outline' : 'border-border-strong opacity-80 hover:pointer-fine:opacity-100',
                dragged === page.id && 'opacity-60',
              )}
            >
              <span className="grid place-items-center" style={{ rotate: `${page.rotation}deg`, width: turned ? `${Math.min(1, 1 / Math.max(ratio, 1 / ratio)) * 100}%` : ratio >= 1 ? '100%' : `${ratio * 100}%` }}>
                <LazyPage ratio={ratio} url={blank ? undefined : thumbnails.urlOf(fileId, page.source)} alt="" broken={!blank && thumbnails.isBroken(fileId, page.source)} onVisible={() => !blank && thumbnails.request(fileId, page.source)} className="w-full" />
              </span>
              <span aria-hidden="true" className="absolute right-0.5 bottom-0.5 rounded-sm bg-bg/80 px-1 text-caption leading-tight text-fg tabular-nums">
                {index + 1}
              </span>
            </button>
          )
        })}
      </div>
      <FilePickerButton variant="ghost" icon={RefreshCw} accept={accept} multiple={false} disabled={busy} onFiles={onReplace} className="shrink-0 px-3" aria-label="Trocar PDF">
        {/* Com o nome também no celular: só as setas em círculo pareciam "atualizar". */}
        Trocar
      </FilePickerButton>
    </div>
  )
}
