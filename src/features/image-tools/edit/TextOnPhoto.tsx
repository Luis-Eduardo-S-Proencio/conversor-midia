import { useEffect, useRef } from 'react'
import { lengthInContent, type FramePlan, type TextElement } from '../../../core/image/photo-edit'
import { elementBox } from '../../../core/image/photo-elements'
import { TEXT_LOOK, layoutText, textWeight } from '../../../core/image/text-shape'
import { fontOf } from '../../../core/video/text'

/** O mesmo do painel. */
const MAX_LETTERS = 300
/** O texto de um elemento recém-criado: ao começar a escrever, sai inteiro. */
const SAMPLE = 'Seu texto'

let measurer: CanvasRenderingContext2D | null | undefined

function measure(text: string, font: string): number {
  measurer ??= document.createElement('canvas').getContext('2d')
  if (!measurer) return 0
  measurer.font = font
  return measurer.measureText(text).width
}

interface TextOnPhotoProps {
  element: TextElement
  plan: FramePlan
  /** Px da tela por px do arquivo. */
  zoom: number
  onChange: (element: TextElement) => void
  onEnd: () => void
}

/**
 * Escrever direto no texto da foto. As letras são transparentes: quem aparece é o texto desenhado pela camada, que
 * muda a cada tecla; daqui vêm só o cursor e o teclado, no mesmo lugar, tamanho e fonte. A moldura é a do texto
 * selecionado (`PhotoStage`): o campo não tem a dele.
 */
export function TextOnPhoto({ element, plan, zoom, onChange, onEnd }: TextOnPhotoProps) {
  const area = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const field = area.current
    if (!field) return
    const start = () => {
      field.focus({ preventScroll: true })
      if (field.value === SAMPLE) field.select()
      else field.setSelectionRange(field.value.length, field.value.length)
    }
    start()
    if (document.activeElement === field) return
    // Uma janela ainda está saindo e prende o foco: começa assim que ela fecha.
    const sheet = document.querySelector('dialog[open]')
    sheet?.addEventListener('close', start, { once: true })
    return () => sheet?.removeEventListener('close', start)
  }, [])

  const box = elementBox(plan, element)
  const size = lengthInContent(plan, element.size) * zoom
  const { spacing = TEXT_LOOK.spacing, leading = TEXT_LOOK.leading } = element
  const layout = layoutText({ ...element, curve: 0 }, size, measure)
  const width = layout.width + size * 2
  const { height } = layout
  // No CSS, a última letra da linha também leva o espaço: sem isto, o cursor ficaria um pouco à esquerda do desenho.
  const trailing = element.align === 'left' ? 0 : spacing * size * (element.align === 'center' ? 0.5 : 1)
  return (
    <textarea
      ref={area}
      aria-label="Texto"
      value={element.text}
      maxLength={MAX_LETTERS}
      wrap="off"
      rows={1}
      spellCheck={false}
      onChange={(event) => onChange({ ...element, text: event.currentTarget.value })}
      onBlur={onEnd}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.currentTarget.blur()
      }}
      className="absolute resize-none overflow-hidden border-0 bg-transparent p-0 text-transparent caret-accent outline-none select-text selection:bg-accent-soft"
      style={{ left: box.x * zoom - width / 2 + trailing, top: box.y * zoom - height / 2, width, height, paddingInline: size, rotate: `${element.rotation}deg`, fontFamily: fontOf(element.font).family, fontWeight: textWeight(element), fontStyle: element.italic ? 'italic' : undefined, fontSize: size, lineHeight: leading, letterSpacing: spacing * size, textTransform: element.upper ? 'uppercase' : undefined, textAlign: element.align }}
    />
  )
}
