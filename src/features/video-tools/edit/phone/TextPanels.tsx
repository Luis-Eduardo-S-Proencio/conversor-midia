import { Bold, Italic } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ColorStrip } from '../../../../components/ui/ColorField'
import { cx } from '../../../../components/ui/cx'
import { Slider } from '../../../../components/ui/Slider'
import type { TimeRange } from '../../../../core/audio/ranges'
import type { Dimensions } from '../../../../core/image/resize'
import { TEXT_COLORS, TEXT_LIMITS, backName, canvasMeasure, isBold, layoutText, textColors, withBackColor, withLetterColor, type TextCanvas, type VideoText } from '../../../../core/video/text'
import { hasBold } from '../../../../workers/text-font-files'
import { fromSlider, toSlider } from '../text-look'
import { FontChoices, StyleChoices } from '../TextPanel'
import { PressButton, Stepper } from './controls'

type ChangeText = (change: (text: VideoText) => VideoText) => void

interface TextPanelsProps {
  /** A aba aberta ("texto-escrever"...). */
  tab: string
  text: VideoText
  /** Medidas do arquivo: o lugar é escolhido contando o tamanho do texto. */
  output: Dimensions
  span: TimeRange
  total: number
  time: number
  onChange: ChangeText
  onSpan: (span: TimeRange) => void
  onEverywhere: () => void
  disabled: boolean
}

const NO_LABEL = '[&>span]:sr-only'

/** As abas do texto escolhido no celular: cada uma mostra uma coisa, e o vídeo fica à vista o tempo todo. */
export function TextPanels({ tab, text, output, span, total, time, onChange, onSpan, onEverywhere, disabled }: TextPanelsProps) {
  switch (tab) {
    case 'texto-escrever':
      return (
        <>
          <WriteField text={text} onChange={onChange} disabled={disabled} />
          <SizeSlider text={text} onChange={onChange} disabled={disabled} />
        </>
      )
    case 'texto-estilo':
      return (
        <>
          <div className="flex gap-2">
            <PressButton icon={Bold} label="Negrito" pressed={isBold(text)} disabled={disabled || !hasBold(text.font ?? 'inter')} onClick={() => onChange((current) => ({ ...current, bold: !isBold(current) }))} />
            <PressButton icon={Italic} label="Itálico" pressed={text.italic ?? false} disabled={disabled} onClick={() => onChange((current) => ({ ...current, italic: !current.italic || undefined }))} />
          </div>
          <StyleChoices text={text} onChange={onChange} className={NO_LABEL} />
        </>
      )
    case 'texto-fonte':
      return <FontChoices text={text} onChange={onChange} className={NO_LABEL} />
    case 'texto-cor':
      return <TextColors text={text} onChange={onChange} disabled={disabled} />
    case 'texto-lugar':
      return <TextPlace text={text} output={output} onChange={onChange} disabled={disabled} />
    default:
      return <WhenFields span={span} total={total} time={time} onSpan={onSpan} onEverywhere={onEverywhere} disabled={disabled} />
  }
}

interface FieldProps {
  text: VideoText
  onChange: ChangeText
  disabled: boolean
}

function WriteField({ text, onChange, disabled }: FieldProps) {
  const field = useRef<HTMLTextAreaElement>(null)
  // Quem abre quer escrever: o teclado já sobe, com o cursor no fim.
  useEffect(() => {
    const element = field.current
    element?.focus({ preventScroll: true })
    element?.setSelectionRange(element.value.length, element.value.length)
  }, [])
  return (
    <textarea
      ref={field}
      aria-label="Texto"
      value={text.text}
      maxLength={TEXT_LIMITS.maxLength}
      rows={2}
      placeholder="Digite o texto"
      disabled={disabled}
      onChange={(event) => {
        const { value } = event.currentTarget
        onChange((current) => ({ ...current, text: value }))
      }}
      className="w-full resize-none rounded-md border border-stroke bg-surface-2 px-3 py-2 text-base text-fg placeholder:text-fg-subtle focus-visible:border-accent"
    />
  )
}

const SizeSlider = ({ text, onChange, disabled }: FieldProps) => (
  <Slider
    label="Tamanho"
    value={toSlider(text.size)}
    resetTo={toSlider(TEXT_LIMITS.defaultSize)}
    formatValue={(value) => `${value}%`}
    disabled={disabled}
    onChange={(value) => onChange((current) => ({ ...current, size: fromSlider(value) }))}
  />
)

/** A cor da letra e, ao lado, a do que fica atrás dela, cada uma por si. */
function TextColors({ text, onChange, disabled }: FieldProps) {
  const [behind, setBehind] = useState(false)
  const { letter, back } = textColors(text)
  const name = backName(text)
  const parts = [
    { behind: false, label: 'Letra', color: letter },
    { behind: true, label: name ?? 'Fundo', color: back },
  ]
  return (
    <>
      <div role="group" aria-label="O que colorir" className="flex gap-1 rounded-md bg-surface-2 p-1">
        {parts.map((part) => (
          <button
            key={part.label}
            type="button"
            aria-pressed={part.behind === behind}
            onClick={() => setBehind(part.behind)}
            className="pressable flex h-11 flex-1 items-center justify-center gap-2 rounded-sm text-sm font-semibold text-fg-muted aria-pressed:bg-surface-hover aria-pressed:text-fg forced-colors:aria-pressed:outline"
          >
            <span aria-hidden="true" className={cx('size-4.5 rounded-full ring-1 ring-border-strong ring-inset', part.color === null && 'border border-dashed border-fg-subtle')} style={part.color ? { backgroundColor: part.color } : undefined} />
            {part.label}
          </button>
        ))}
      </div>
      {behind ? (
        <ColorStrip key="fundo" grid label={`Cor: ${name ?? 'Fundo'}`} value={back?.startsWith('#') ? back : back === null ? null : '#000000'} colors={TEXT_COLORS} disabled={disabled} onChange={(color) => onChange((current) => withBackColor(current, color))} onClear={() => onChange((current) => withBackColor(current, null))} />
      ) : (
        <ColorStrip key="letra" grid label="Cor da letra" value={letter} colors={TEXT_COLORS} disabled={disabled} onChange={(color) => onChange((current) => withLetterColor(current, color))} />
      )}
    </>
  )
}

const ACROSS = [
  { at: 0.05, name: 'à esquerda' },
  { at: 0.5, name: 'no centro' },
  { at: 0.95, name: 'à direita' },
] as const
const DOWN = [
  { at: 0.14, name: 'Em cima' },
  { at: 0.5, name: 'No meio' },
  { at: 0.86, name: 'Embaixo' },
] as const

let pen: CanvasRenderingContext2D | null | undefined
/** Metade da largura e da altura do texto, em frações do quadro. */
function halfSize(text: VideoText, frame: Dimensions): { x: number; y: number } {
  pen ??= document.createElement('canvas').getContext('2d')
  if (!pen) return { x: 0.2, y: 0.05 }
  const { bounds } = layoutText(text, frame, canvasMeasure(pen as unknown as TextCanvas))
  return { x: bounds.width / frame.width / 2, y: bounds.height / frame.height / 2 }
}

/** O ponto de um dos nove lugares, com o texto inteiro dentro do quadro. */
function spotOf(half: { x: number; y: number }, across: number, down: number): { x: number; y: number } {
  const x = across < 0.5 ? half.x + 0.03 : 0.97 - half.x
  const y = down < 0.5 ? half.y + 0.04 : 0.96 - half.y
  return { x: across === 0.5 || half.x >= 0.47 ? 0.5 : x, y: down === 0.5 || half.y >= 0.46 ? 0.5 : y }
}

function TextPlace({ text, output, onChange, disabled }: FieldProps & { output: Dimensions }) {
  const half = halfSize(text, output)
  return (
    <div className="flex items-center gap-4">
      <div role="group" aria-label="Lugar do texto" className="grid w-36 shrink-0 grid-cols-3 gap-1">
        {DOWN.flatMap((down) =>
          ACROSS.map((across) => {
            const spot = spotOf(half, across.at, down.at)
            const here = Math.abs(spot.x - text.x) < 0.02 && Math.abs(spot.y - text.y) < 0.02
            return (
              <button
                key={`${down.at}-${across.at}`}
                type="button"
                aria-label={`${down.name}, ${across.name}`}
                aria-pressed={here}
                disabled={disabled}
                onClick={() => onChange((current) => ({ ...current, ...spot }))}
                className="pressable grid h-11 place-items-center rounded-md border border-border bg-surface-2 text-stroke aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent"
              >
                <span aria-hidden="true" className="h-1.5 w-3 rounded-full bg-current" />
              </button>
            )
          }),
        )}
      </div>
      <div className="grid min-w-0 flex-1 gap-3">
        <SizeSlider text={text} onChange={onChange} disabled={disabled} />
        <Slider label="Girar" min={-180} max={180} value={text.angle ?? 0} resetTo={0} formatValue={(value) => `${value}°`} disabled={disabled} onChange={(angle) => onChange((current) => ({ ...current, angle: angle || undefined }))} />
      </div>
    </div>
  )
}

interface WhenFieldsProps {
  /** Quando aparece (ou toca), em tempo do vídeo editado. */
  span: TimeRange
  total: number
  time: number
  onSpan: (span: TimeRange) => void
  onEverywhere: () => void
  /** A música "toca" e o texto "aparece". */
  music?: boolean
  disabled: boolean
}

const STEP = 0.5

/** Quando o texto aparece ou a música toca: as duas pontas de meio em meio segundo e dois atalhos. */
export function WhenFields({ span, total, time, onSpan, onEverywhere, music = false, disabled }: WhenFieldsProps) {
  const { start, end } = span
  const least = Math.min(STEP, total)
  return (
    <>
      <Stepper label={music ? 'Começa em' : 'Aparece em'} value={start} step={STEP} disabled={disabled} onChange={(at) => onSpan({ start: Math.min(Math.max(0, at), Math.max(0, end - least)), end })} />
      <Stepper label={music ? 'Termina em' : 'Some em'} value={end} step={STEP} disabled={disabled} onChange={(at) => onSpan({ start, end: Math.max(Math.min(total, at), start + least) })} />
      <div className="flex gap-2">
        <PressButton
          label="Começar na linha"
          pressed={Math.abs(start - time) < 0.01}
          disabled={disabled}
          onClick={() => {
            const from = Math.min(time, Math.max(0, total - least))
            onSpan({ start: from, end: Math.min(total, from + end - start) })
          }}
        />
        <PressButton label="No vídeo todo" pressed={start < 0.01 && end > total - 0.01} disabled={disabled} onClick={onEverywhere} />
      </div>
    </>
  )
}
