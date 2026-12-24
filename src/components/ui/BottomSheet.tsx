import { Check, X } from 'lucide-react'
import { useEffect, useId, useRef, type PointerEvent, type ReactNode } from 'react'
import { IconButton } from './Button'
import { cx } from './cx'
import { useModalDialog } from './useModalDialog'

interface BottomSheetProps {
  open: boolean
  /** Fechar sem aplicar: ✕, Esc, toque no fundo, arrastar para baixo, voltar do Android. */
  onClose: () => void
  title: string
  description?: ReactNode
  /** Painel de ferramenta: mostra o ✓, que aplica (e o pai fecha). */
  onApply?: () => void
  applyLabel?: string
  closeLabel?: string
  /** Rodapé fixo (ex.: botão principal). */
  footer?: ReactNode
  /** Sem escurecer o fundo e até a metade da tela: o que está atrás (a prévia do editor) continua à vista. */
  clear?: boolean
  /** Não fecha por engano (✕, Esc, toque no fundo, arrastar): há algo em andamento. */
  locked?: boolean
  children?: ReactNode
  className?: string
}

/** Arrastar além disto (px), ou rápido além de FLING_DISTANCE, fecha. */
const CLOSE_DISTANCE = 120
const FLING_DISTANCE = 40
const FLING_SPEED = 0.6 // px/ms

/**
 * Painel que sobe de baixo: raio 24 no topo, alça, até 85% da altura da tela.
 * Fecha arrastando a alça (ou o título) para baixo. A partir de 768 px fica centralizado embaixo,
 * com largura limitada; a partir de 1024 px, no meio da tela, sem a alça (como um diálogo).
 */
export function BottomSheet({
  open,
  onClose,
  title,
  description,
  onApply,
  applyLabel = 'Aplicar',
  closeLabel = 'Cancelar',
  footer,
  clear = false,
  locked = false,
  children,
  className,
}: BottomSheetProps) {
  const titleId = useId()
  const descriptionId = useId()
  const { ref: dialogRef, onCancel: handleCancel, onClick: handleBackdropClick } = useModalDialog(open, onClose)
  const panel = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  // Cada abertura começa do alto: o conteúdo pode ser outro (os grupos dos editores usam a mesma folha).
  useEffect(() => {
    if (open && body.current) body.current.scrollTop = 0
  }, [open])
  const drag = useRef<{ startY: number; startTime: number; offset: number } | null>(null)
  const handle = useRef<HTMLSpanElement>(null)

  function setOffset(offset: number) {
    const element = panel.current
    if (!element) return
    element.style.translate = offset > 0 ? `0 ${offset}px` : ''
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    // Só o botão principal do mouse, dedo ou caneta; e não quando o toque começa num botão.
    if (locked || event.button !== 0 || (event.target as HTMLElement).closest('button')) return
    // Sem a alça à vista (no meio da tela, no computador), o painel não se arrasta.
    if (handle.current && getComputedStyle(handle.current).display === 'none') return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { startY: event.clientY, startTime: event.timeStamp, offset: 0 }
    panel.current?.setAttribute('data-dragging', '')
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const state = drag.current
    if (!state) return
    // Para cima, resiste (o painel não descola do chão).
    const delta = event.clientY - state.startY
    state.offset = delta > 0 ? delta : delta / 6
    setOffset(state.offset)
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    const state = drag.current
    if (!state) return
    drag.current = null
    panel.current?.removeAttribute('data-dragging')
    const elapsed = Math.max(1, event.timeStamp - state.startTime)
    const fling = state.offset > FLING_DISTANCE && state.offset / elapsed > FLING_SPEED
    if (state.offset > CLOSE_DISTANCE || fling) {
      // Continua descendo a partir de onde o dedo soltou; depois de fechado, volta ao lugar.
      if (panel.current) panel.current.style.translate = '0 100%'
      onClose()
      window.setTimeout(() => setOffset(0), 260)
      return
    }
    setOffset(0)
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={handleCancel}
      onClick={handleBackdropClick}
      className="sheet-dialog"
      data-clear={clear || undefined}
      // Sem isto, o Chrome fecha o diálogo no segundo Esc mesmo com o pedido recusado.
      {...(locked && { closedby: 'none' })}
    >
      <div
        ref={panel}
        className={cx(
          'sheet-panel flex w-full flex-col rounded-t-xl border border-b-0 border-border-strong bg-surface-1 text-fg shadow-sheet',
          // Celular deitado: o painel dos editores vira uma coluna à direita, da altura abaixo do cabeçalho (`--sheet-side`).
          clear ? 'max-h-[48dvh] short:h-[calc(100dvh-var(--header-h)-env(safe-area-inset-top))] short:max-h-none short:rounded-tr-none short:border-r-0 short:pr-[env(safe-area-inset-right)]' : 'max-h-[85dvh]',
          // O painel dos editores (`clear`) fica na largura toda também no tablet, como no celular: no meio, por cima da
          // barra de grupos, deixava pedaços dela aparecendo dos lados.
          clear ? 'pb-[env(safe-area-inset-bottom)]' : 'pb-[env(safe-area-inset-bottom)] md:mb-4 md:rounded-xl md:border-b md:pb-0 lg:mb-0',
          className,
        )}
      >
        <div
          className={cx(
            'shrink-0 px-4 pt-2 pb-3 select-none lg:pt-3',
            !locked && 'cursor-grab touch-none active:cursor-grabbing lg:cursor-auto lg:active:cursor-auto',
          )}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          {/* No computador o painel fica no meio da tela, como um diálogo: a alça de arrastar não serve ao mouse. */}
          <span ref={handle} aria-hidden="true" className="mx-auto block h-1 w-9 rounded-full bg-fg-subtle/60 lg:hidden" />
          <div className="mt-2 flex min-h-11 items-center gap-2 lg:mt-0">
            {locked ? (
              <span aria-hidden="true" className="size-11 shrink-0" />
            ) : (
              // A dica fica acima: o ✕ recebe o foco ao abrir, e embaixo dele está o conteúdo do painel.
              <IconButton icon={X} label={closeLabel} onClick={onClose} tooltipSide="above" className="-ml-2" />
            )}
            <div className="min-w-0 flex-1 text-center">
              {/* Até duas linhas: títulos longos ("O que fazer com este arquivo?") não são cortados no celular. */}
              <h2 id={titleId} className="line-clamp-2 font-sans text-base font-semibold text-balance break-words">
                {title}
              </h2>
            </div>
            {onApply ? (
              <IconButton icon={Check} label={applyLabel} variant="primary" size="sm" onClick={onApply} className="-mr-1 rounded-full" />
            ) : (
              <span aria-hidden="true" className="size-11 shrink-0" />
            )}
          </div>
          {description && (
            <p id={descriptionId} className="mt-1 text-center text-secondary text-fg-muted">
              {description}
            </p>
          )}
        </div>
        <div ref={body} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
          {children}
        </div>
        {footer && <div className="shrink-0 border-t border-border px-4 pt-3 pb-4">{footer}</div>}
      </div>
    </dialog>
  )
}
