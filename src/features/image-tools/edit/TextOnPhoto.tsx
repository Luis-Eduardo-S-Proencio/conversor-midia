import { useEffect, useRef } from 'react'
import { lengthInContent, type FramePlan, type TextElement } from '../../../core/image/photo-edit'
import { elementBox } from '../../../core/image/photo-elements'
import { fontOf } from '../../../core/video/text'

/** O mesmo do painel. */
const MAX_LETTERS = 300
/** O texto de um elemento recém-criado: ao começar a escrever, sai inteiro. */
const SAMPLE = 'Seu texto'

let measurer: CanvasRenderingContext2D | null | undefined

function widestLine(text: string, font: string): number {
  measurer ??= document.createElement('canvas').getContext('2d')
  if (!measurer) return 0
  const context = measurer
  context.font = font
  return Math.max(...text.split('\n').map((line) => context.measureText(line).width))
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
 * muda a cada tecla; daqui vêm só o cursor e o teclado, no mesmo lugar, tamanho e fonte.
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
    // A folha do celular ainda está saindo e prende o foco: começa assim que ela fecha.
    const sheet = document.querySelector('dialog[open]')
    sheet?.addEventListener('close', start, { once: true })
    return () => sheet?.removeEventListener('close', start)
  }, [])

  const box = elementBox(plan, element)
  const font = fontOf(element.font)
  const size = lengthInContent(plan, element.size) * zoom
  const weight = font.weight ?? (element.bold ? 800 : 500)
  const width = widestLine(element.text, `${weight} ${size}px ${font.family}`) + size * 2
  const height = element.text.split('\n').length * size * 1.2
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
      className="absolute resize-none overflow-hidden border-0 bg-transparent p-0 text-transparent caret-accent outline-2 outline-accent select-text selection:bg-accent-soft"
      style={{ left: box.x * zoom - width / 2, top: box.y * zoom - height / 2, width, height, paddingInline: size, rotate: `${element.rotation}deg`, fontFamily: font.family, fontWeight: weight, fontSize: size, lineHeight: 1.2, textAlign: element.align }}
    />
  )
}
