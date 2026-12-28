import { Eraser, Image as ImageIcon, PenLine, Type } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { FilePickerButton } from '../../../components/tool/FilePickerButton'
import { Button } from '../../../components/ui/Button'
import { cx } from '../../../components/ui/cx'
import { DockOption } from '../../../components/ui/dock'
import { useDock } from '../../../components/ui/dock-context'
import { Field } from '../../../components/ui/Field'
import { Input } from '../../../components/ui/Input'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { acceptOf } from '../../../core/file-kind'
import { fontOf } from '../../../core/video/text'
import { textFontLoader } from '../../../workers/text-font-files'

export type Signature =
  | { kind: 'ink'; points: Array<Array<readonly [number, number]>>; width: number; height: number; color: string }
  | { kind: 'image'; blob: Blob; width: number; height: number }

interface SignaturePadProps {
  onDone: (signature: Signature) => void
  disabled: boolean
}

type Mode = 'draw' | 'type' | 'image'
type Point = readonly [number, number]

const MODES: ReadonlyArray<{ value: Mode; label: string }> = [
  { value: 'draw', label: 'Desenhar' },
  { value: 'type', label: 'Digitar' },
  { value: 'image', label: 'Imagem' },
]

const COLORS = [
  { value: '#0b1f66', label: 'Azul' },
  { value: '#000000', label: 'Preto' },
]

/** O traço recortado na própria área, com pontos de 0 a 1. */
function cropInk(strokes: readonly Point[][]): Omit<Extract<Signature, { kind: 'ink' }>, 'kind' | 'color'> | null {
  const all = strokes.flat()
  if (all.length < 2) return null
  const xs = all.map(([x]) => x)
  const ys = all.map(([, y]) => y)
  const x0 = Math.min(...xs)
  const y0 = Math.min(...ys)
  const width = Math.max(4, Math.max(...xs) - x0)
  const height = Math.max(4, Math.max(...ys) - y0)
  return { width, height, points: strokes.filter((stroke) => stroke.length > 1).map((stroke) => stroke.map(([x, y]) => [(x - x0) / width, (y - y0) / height] as const)) }
}

async function imageSize(blob: Blob): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(blob)
  const size = { width: bitmap.width, height: bitmap.height }
  bitmap.close()
  return size
}

const TYPED_SIZE = 160

/** O nome em letra cursiva, com fundo transparente, do tamanho exato do texto. */
async function typedSignature(text: string, color: string): Promise<Signature | null> {
  await textFontLoader(document.fonts)('cursiva')
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) return null
  const font = `700 ${TYPED_SIZE}px ${fontOf('cursiva').family}`
  context.font = font
  const metrics = context.measureText(text)
  const pad = 12
  canvas.width = Math.ceil(metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight) + pad * 2
  canvas.height = Math.ceil(metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent) + pad * 2
  context.font = font
  context.fillStyle = color
  context.fillText(text, pad + metrics.actualBoundingBoxLeft, pad + metrics.actualBoundingBoxAscent)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  return blob && { kind: 'image', blob, width: canvas.width, height: canvas.height }
}

/** Criar a assinatura: desenhar com o dedo ou o mouse, digitar o nome ou usar uma imagem. */
export function SignaturePad({ onDone, disabled }: SignaturePadProps) {
  const dock = useDock()
  const [mode, setMode] = useState<Mode>('draw')
  const [color, setColor] = useState(COLORS[0]?.value ?? '#000000')
  const [text, setText] = useState('')
  const [strokes, setStrokes] = useState<Point[][]>([])
  const [failure, setFailure] = useState<{ of: Mode; text: string } | null>(null)
  // Na barra do celular, a área só existe com Desenhar aberto: ao entrar, os traços são desenhados de novo.
  const canvas = useRef<HTMLCanvasElement>(null)
  const [pad, setPad] = useState<HTMLCanvasElement | null>(null)
  const attach = useCallback((element: HTMLCanvasElement | null) => {
    canvas.current = element
    setPad(element)
  }, [])
  const drawing = useRef(false)

  useEffect(() => {
    const element = canvas.current
    const context = element?.getContext('2d')
    if (!element || !context) return
    const ratio = window.devicePixelRatio || 1
    element.width = element.clientWidth * ratio
    element.height = element.clientHeight * ratio
    context.scale(ratio, ratio)
    context.strokeStyle = color
    context.lineWidth = 2.5
    context.lineCap = 'round'
    context.lineJoin = 'round'
    for (const stroke of strokes) {
      context.beginPath()
      for (const [index, [x, y]] of stroke.entries()) if (index === 0) context.moveTo(x, y)
      else context.lineTo(x, y)
      context.stroke()
    }
  }, [strokes, color, pad])

  const pointOf = (event: PointerEvent<HTMLCanvasElement>): Point => {
    const box = event.currentTarget.getBoundingClientRect()
    return [event.clientX - box.left, event.clientY - box.top]
  }

  function finish(of: Mode, signature: Signature | null) {
    if (!signature) {
      setFailure({ of, text: 'Não foi possível criar a assinatura. Tente de outra forma.' })
      return
    }
    setStrokes([])
    setText('')
    setFailure(null)
    onDone(signature)
  }

  async function apply(kind: Mode) {
    if (kind === 'draw') {
      const ink = cropInk(strokes)
      if (!ink) setFailure({ of: 'draw', text: 'Desenhe a assinatura na área branca.' })
      else finish('draw', { kind: 'ink', color, ...ink })
    } else if (text.trim() === '') setFailure({ of: 'type', text: 'Digite o nome.' })
    else finish('type', await typedSignature(text.trim(), color))
  }

  async function pickImage([file]: File[]) {
    if (!file) return
    try {
      finish('image', { kind: 'image', blob: file, ...(await imageSize(file)) })
    } catch {
      setFailure({ of: 'image', text: 'Não foi possível ler esta imagem.' })
    }
  }

  const area = (
    <canvas
      ref={attach}
      role="img"
      aria-label="Área para desenhar a assinatura"
      className={cx(dock ? 'h-28' : 'h-48', 'w-full touch-none rounded-lg border border-border-strong bg-paper')}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        drawing.current = true
        const point = pointOf(event)
        setStrokes((current) => [...current, [point]])
      }}
      onPointerMove={(event) => {
        if (!drawing.current) return
        const point = pointOf(event)
        setStrokes((current) => [...current.slice(0, -1), [...(current.at(-1) ?? []), point]])
      }}
      onPointerUp={() => {
        drawing.current = false
      }}
      onPointerCancel={() => {
        drawing.current = false
      }}
    />
  )
  const eraseButton = (
    <Button variant="ghost" icon={Eraser} disabled={disabled || strokes.length === 0} onClick={() => setStrokes([])} className="justify-self-start">
      Apagar
    </Button>
  )
  const nameField = (
    <Field label="Nome">{(control) => <Input {...control} value={text} maxLength={60} autoComplete="name" onChange={(event) => setText(event.currentTarget.value)} />}</Field>
  )
  const errorText = failure && (
    <p role="alert" className="text-sm text-danger">
      {failure.text}
    </p>
  )

  if (dock) {
    const place = (kind: Mode) => (
      <Button disabled={disabled} onClick={() => void apply(kind)}>
        Colocar na página
      </Button>
    )
    return (
      <>
        <DockOption label="Desenhar" icon={PenLine} disabled={disabled}>
          {area}
          <div className="flex justify-between gap-2">
            {eraseButton}
            {place('draw')}
          </div>
          {failure?.of === 'draw' && errorText}
        </DockOption>
        <DockOption label="Digitar" icon={Type} disabled={disabled}>
          {nameField}
          {place('type')}
          {failure?.of === 'type' && errorText}
        </DockOption>
        <FilePickerButton icon={ImageIcon} accept={acceptOf(['png', 'jpeg', 'webp'])} multiple={false} disabled={disabled} onFiles={(files) => void pickImage(files)}>
          Imagem
        </FilePickerButton>
        <SegmentedControl label="Cor" options={COLORS} value={color} onChange={setColor} />
        {failure?.of === 'image' && errorText}
      </>
    )
  }

  return (
    <section aria-label="Nova assinatura" className="grid gap-4">
      <SegmentedControl label="Como assinar" options={MODES} value={mode} onChange={setMode} columns={3} />
      {mode === 'draw' && (
        <>
          {area}
          {eraseButton}
        </>
      )}
      {mode === 'type' && nameField}
      {mode !== 'image' && <SegmentedControl label="Cor" options={COLORS} value={color} onChange={setColor} />}
      {mode === 'image' && (
        <div className="grid gap-2">
          <FilePickerButton accept={acceptOf(['png', 'jpeg', 'webp'])} multiple={false} disabled={disabled} onFiles={(files) => void pickImage(files)}>
            Escolher imagem e colocar na página
          </FilePickerButton>
          <p className="text-xs text-fg-subtle">PNG com fundo transparente fica melhor sobre o documento.</p>
        </div>
      )}
      {mode !== 'image' && (
        // Secundário: o rosa da tela é o Exportar, no alto (dois botões principais na mesma vista confundiam).
        <Button variant="secondary" disabled={disabled} onClick={() => void apply(mode)}>
          Colocar na página
        </Button>
      )}
      {errorText}
      <p className="text-xs text-fg-subtle">Esta é uma assinatura visual, sem certificado digital (ICP-Brasil). A imagem fica apenas neste aparelho.</p>
    </section>
  )
}
