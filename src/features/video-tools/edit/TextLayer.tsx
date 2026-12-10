import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { cx } from '../../../components/ui/cx'
import { canvasMeasure, drawText, layoutText, textsAt, type TextCanvas, type TextLayout, type VideoText } from '../../../core/video/text'
import type { StageRect } from './FrameStage'
import { useFontsReady } from '../../shared/text-fonts'

/** Área mínima de pegar um texto, em px da tela: um texto pequeno (ou ainda vazio) num player de celular fica menor que um dedo. Cresce em volta do texto, sem mudar o lugar dele. */
const MIN_TARGET = 44

/** O retângulo do texto na tela, com pelo menos a área mínima, no mesmo centro. */
function targetStyle(bounds: { x: number; y: number; width: number; height: number }, ratio: number) {
  const width = Math.max(MIN_TARGET, bounds.width / ratio)
  const height = Math.max(MIN_TARGET, bounds.height / ratio)
  return { left: (bounds.x + bounds.width / 2) / ratio - width / 2, top: (bounds.y + bounds.height / 2) / ratio - height / 2, width, height }
}

/** Passo das setas ao mover um texto: 1% do quadro; com Shift, 5%. */
const keyStep = (shift: boolean) => (shift ? 0.05 : 0.01)

interface TextLayerProps {
  /** Onde o quadro do vídeo aparece na prévia. */
  rect: StageRect
  texts: readonly VideoText[]
  /** Instante do vídeo original que o player mostra. */
  sourceTime: number
  selectedId?: number
  onSelect: (id: number) => void
  onMove: (id: number, x: number, y: number) => void
  disabled: boolean
}

/**
 * Os textos por cima do player, desenhados pelas mesmas funções que o Worker usa em cada quadro do arquivo.
 * Por cima do desenho, cada texto visível tem uma área de toque: tocar abre o texto, arrastar o move, e as
 * setas também o movem.
 */
export function TextLayer({ rect, texts, sourceTime, selectedId, onSelect, onMove, disabled }: TextLayerProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ id: number; pointerId: number; x: number; y: number; startX: number; startY: number; moved: boolean } | null>(null)
  const frame = useRef(0)
  const suppressClick = useRef(false)
  const fontsVersion = useFontsReady(texts.map((text) => text.font ?? 'inter'))
  // Tocando, o tempo muda a cada quadro, mas o desenho só muda quando entra ou sai um texto (ou quando os textos mudam).
  const visibleIds = textsAt(texts, sourceTime)
    .map((text) => text.id)
    .join(',')
  const visible = useMemo(() => {
    const ids = new Set(visibleIds.split(',').filter(Boolean).map(Number))
    return texts.filter((text) => ids.has(text.id))
  }, [texts, visibleIds])
  const [layouts, setLayouts] = useState<Map<number, TextLayout>>(new Map())
  const ratio = typeof window === 'undefined' ? 1 : Math.min(2, window.devicePixelRatio || 1)

  // Desenha a cada mudança (tempo, textos, tamanho do player). O quadro de desenho tem a densidade da tela.
  useLayoutEffect(() => {
    const element = canvas.current
    const context = element?.getContext('2d')
    if (!element || !context) return
    const width = Math.max(1, Math.round(rect.width * ratio))
    const height = Math.max(1, Math.round(rect.height * ratio))
    if (element.width !== width) element.width = width
    if (element.height !== height) element.height = height
    context.clearRect(0, 0, width, height)
    const target = context as unknown as TextCanvas
    const measure = canvasMeasure(target)
    const next = new Map<number, TextLayout>()
    for (const text of visible) {
      const layout = layoutText(text, { width, height }, measure)
      drawText(target, text, layout)
      next.set(text.id, layout)
    }
    setLayouts(next)
  }, [rect, ratio, fontsVersion, visible])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  function startDrag(event: PointerEvent<HTMLButtonElement>, text: VideoText) {
    if (disabled || (event.pointerType === 'mouse' && event.button !== 0)) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id: text.id, pointerId: event.pointerId, x: event.clientX, y: event.clientY, startX: text.x, startY: text.y, moved: false }
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    const dx = event.clientX - current.x
    const dy = event.clientY - current.y
    if (!current.moved && Math.hypot(dx, dy) < 4) return
    current.moved = true
    const x = Math.min(1, Math.max(0, current.startX + dx / rect.width))
    const y = Math.min(1, Math.max(0, current.startY + dy / rect.height))
    // Um movimento por quadro de tela.
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => onMove(current.id, x, y))
  }

  function endDrag(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    drag.current = null
    if (current.moved) suppressClick.current = true
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, text: VideoText) {
    const step = keyStep(event.shiftKey)
    const moves: Partial<Record<string, [number, number]>> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    const move = moves[event.key]
    if (!move || disabled) return
    event.preventDefault()
    onMove(text.id, Math.min(1, Math.max(0, text.x + move[0])), Math.min(1, Math.max(0, text.y + move[1])))
  }

  return (
    <div aria-hidden={visible.length === 0 || undefined} className="pointer-events-none absolute" style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}>
      <canvas ref={canvas} className="absolute inset-0 size-full" />
      {visible.map((text) => {
        const layout = layouts.get(text.id)
        if (!layout) return null
        const { bounds } = layout
        const selected = text.id === selectedId
        return (
          <button
            key={text.id}
            type="button"
            aria-label={`Texto: ${text.text || 'sem texto'}`}
            aria-pressed={selected}
            disabled={disabled}
            onPointerDown={(event) => startDrag(event, text)}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onClick={() => {
              if (suppressClick.current) {
                suppressClick.current = false
                return
              }
              onSelect(text.id)
            }}
            onKeyDown={(event) => handleKeyDown(event, text)}
            className={cx(
              'pointer-events-auto absolute cursor-grab touch-none rounded-md active:cursor-grabbing',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg',
              selected && 'outline-solid outline-2 outline-offset-2 outline-accent shadow-[0_0_0_4px_rgb(0_0_0/0.25)]',
            )}
            style={targetStyle(bounds, ratio)}
          />
        )
      })}
    </div>
  )
}
