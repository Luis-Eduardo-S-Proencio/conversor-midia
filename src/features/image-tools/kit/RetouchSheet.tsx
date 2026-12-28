import { Eraser, Paintbrush, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Alert } from '../../../components/ui/Alert'
import { BottomSheet } from '../../../components/ui/BottomSheet'
import { Button } from '../../../components/ui/Button'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Slider } from '../../../components/ui/Slider'
import type { SubjectMask } from '../../../core/image/cutout'
import { userMessage } from '../../../core/user-error'

/** O que a borracha precisa de uma foto do resultado. */
export interface Retouch {
  /** O que aparece hoje (255) e o que já saiu (0). */
  mask: SubjectMask
  /** As cores, numa cópia de até `PICTURE_SIDE`: a foto original ou, no fundo liso, o recorte já feito. */
  picture: () => Promise<Blob>
  /** Refaz o arquivo, na resolução da foto, com a máscara retocada. */
  save: (mask: SubjectMask) => Promise<Blob>
}

interface Stroke {
  erase: boolean
  /** Diâmetro, em parte do lado menor da foto. */
  size: number
  /** x e y alternados, de 0 a 1 na foto. */
  points: number[]
}

/** Lado maior da foto na tela da borracha: nítida ampliada, e leve num aparelho simples. */
export const PICTURE_SIDE = 1400
/** O que saiu continua à vista, bem fraco: dá para saber onde restaurar. */
const GHOST = 0.22
const MAX_ZOOM = 6

interface Scene {
  picture: ImageBitmap
  /** A máscara como transparência de um canvas quadrado, sem os traços. */
  base: HTMLCanvasElement
  /** Com os traços. */
  current: HTMLCanvasElement
  /** A foto cortada pela máscara, antes de ir para a tela. */
  cut: HTMLCanvasElement
}

function newCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function maskCanvas({ data, side }: SubjectMask): HTMLCanvasElement {
  const canvas = newCanvas(side, side)
  const pixels = new ImageData(side, side)
  for (let index = 0; index < data.length; index += 1) pixels.data[index * 4 + 3] = data[index] ?? 0
  canvas.getContext('2d')?.putImageData(pixels, 0, 0)
  return canvas
}

function readMask(canvas: HTMLCanvasElement): SubjectMask {
  const side = canvas.width
  const data = new Uint8Array(side * side)
  const pixels = canvas.getContext('2d')?.getImageData(0, 0, side, side).data
  if (pixels) for (let index = 0; index < data.length; index += 1) data[index] = pixels[index * 4 + 3] ?? 0
  return { data, side }
}

/** Um traço na máscara, que é a foto esticada num quadrado: a ponta redonda é esticada junto. */
function paintStroke(canvas: HTMLCanvasElement, { erase, size, points }: Stroke, picture: { width: number; height: number }): void {
  const context = canvas.getContext('2d')
  if (!context) return
  context.save()
  context.scale(canvas.width / picture.width, canvas.height / picture.height)
  context.globalCompositeOperation = erase ? 'destination-out' : 'source-over'
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.lineWidth = size * Math.min(picture.width, picture.height)
  context.beginPath()
  for (let index = 0; index + 1 < points.length; index += 2) context.lineTo((points[index] ?? 0) * picture.width, (points[index + 1] ?? 0) * picture.height)
  // Um toque só: um ponto do tamanho da ponta.
  if (points.length === 2) context.lineTo((points[0] ?? 0) * picture.width + 0.01, (points[1] ?? 0) * picture.height)
  context.stroke()
  context.restore()
}

function drawScene(target: HTMLCanvasElement, { picture, current, cut }: Scene): void {
  const context = target.getContext('2d')
  const cutter = cut.getContext('2d')
  if (!context || !cutter) return
  const { width, height } = target
  cutter.globalCompositeOperation = 'copy'
  cutter.drawImage(picture, 0, 0)
  cutter.globalCompositeOperation = 'destination-in'
  cutter.drawImage(current, 0, 0, width, height)
  context.clearRect(0, 0, width, height)
  context.globalAlpha = GHOST
  context.drawImage(picture, 0, 0)
  context.globalAlpha = 1
  context.drawImage(cut, 0, 0)
}

async function openScene({ mask, picture }: Retouch): Promise<Scene> {
  const small = await createImageBitmap(await picture())
  return { picture: small, base: maskCanvas(mask), current: maskCanvas(mask), cut: newCanvas(small.width, small.height) }
}

interface View {
  zoom: number
  x: number
  y: number
}

const FIT: View = { zoom: 1, x: 0, y: 0 }

/** Um dedo (ou o mouse) pinta; dois ampliam e movem a foto. */
function Painter({ scene, strokes, erase, size, onStroke }: { scene: Scene; strokes: readonly Stroke[]; erase: boolean; size: number; onStroke: (stroke: Stroke) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawing = useRef<{ id: number; stroke: Stroke } | null>(null)
  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ distance: number; x: number; y: number; view: View } | null>(null)
  const frame = useRef(0)
  const [view, setView] = useState(FIT)

  useEffect(() => {
    const context = scene.current.getContext('2d')
    if (!context || !canvas.current) return
    context.globalCompositeOperation = 'copy'
    context.drawImage(scene.base, 0, 0)
    context.globalCompositeOperation = 'source-over'
    for (const stroke of strokes) paintStroke(scene.current, stroke, scene.picture)
    drawScene(canvas.current, scene)
  }, [scene, strokes])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  function pointAt(event: PointerEvent): [number, number] {
    const box = canvas.current?.getBoundingClientRect()
    return box ? [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height] : [0, 0]
  }

  function redraw() {
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      if (drawing.current) paintStroke(scene.current, drawing.current.stroke, scene.picture)
      if (canvas.current) drawScene(canvas.current, scene)
    })
  }

  const spread = () => {
    const [a, b] = [...fingers.current.values()]
    return a && b ? { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null
  }

  function finish() {
    const done = drawing.current
    drawing.current = null
    if (done) onStroke(done.stroke)
  }

  function handleDown(event: PointerEvent) {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (fingers.current.size === 1) {
      drawing.current = { id: event.pointerId, stroke: { erase, size, points: pointAt(event) } }
      redraw()
      return
    }
    // O segundo dedo: o pedacinho pintado pelo primeiro, se houver, fica como um traço (dá para desfazer).
    if ((drawing.current?.stroke.points.length ?? 0) > 6) finish()
    else drawing.current = null
    const start = spread()
    if (start) pinch.current = { ...start, view }
  }

  function handleMove(event: PointerEvent) {
    if (!fingers.current.has(event.pointerId)) return
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const start = pinch.current
    const now = spread()
    if (start && now) {
      const zoom = Math.min(MAX_ZOOM, Math.max(1, (start.view.zoom * now.distance) / start.distance))
      setView(zoom === 1 ? FIT : { zoom, x: start.view.x + now.x - start.x, y: start.view.y + now.y - start.y })
      return
    }
    if (drawing.current?.id !== event.pointerId) return
    drawing.current.stroke.points.push(...pointAt(event))
    redraw()
  }

  function handleUp(event: PointerEvent) {
    fingers.current.delete(event.pointerId)
    if (pinch.current) {
      if (fingers.current.size === 0) pinch.current = null
      return
    }
    if (drawing.current?.id === event.pointerId) finish()
  }

  return (
    <div className="grid touch-none place-items-center overflow-hidden rounded-lg border border-border bg-stage select-none">
      <canvas
        ref={canvas}
        role="img"
        aria-label="Foto para retocar"
        width={scene.picture.width}
        height={scene.picture.height}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
        className="block max-h-[46dvh] max-w-full cursor-crosshair touch-none bg-checker short:max-h-[40dvh]"
        style={{ translate: `${view.x}px ${view.y}px`, scale: view.zoom }}
      />
    </div>
  )
}

const TOOLS = [
  { value: 'erase', label: 'Apagar', icon: Eraser },
  { value: 'restore', label: 'Restaurar', icon: Paintbrush },
] as const

/** A borracha do Remover fundo: apaga o que sobrou (ou um dos objetos) e devolve o que saiu por engano. */
export function RetouchSheet({ retouch, onClose, onDone }: { retouch: Retouch; onClose: () => void; onDone: (blob: Blob, mask: SubjectMask) => void }) {
  const [scene, setScene] = useState<Scene | null>(null)
  const [strokes, setStrokes] = useState<readonly Stroke[]>([])
  const [tool, setTool] = useState<'erase' | 'restore'>('erase')
  const [size, setSize] = useState(12)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(true)

  useEffect(() => {
    let alive = true
    let opened: Scene | null = null
    openScene(retouch).then(
      (next) => {
        if (!alive) return next.picture.close()
        opened = next
        setScene(next)
      },
      (failure: unknown) => {
        if (import.meta.env.DEV) console.error(failure)
        if (alive) setError('Não foi possível abrir a foto para retocar. Feche outros aplicativos e tente novamente.')
      },
    )
    return () => {
      alive = false
      opened?.picture.close()
    }
  }, [retouch])

  function close() {
    setOpen(false)
    onClose()
  }

  async function apply() {
    if (!scene) return
    setSaving(true)
    setError('')
    try {
      const mask = readMask(scene.current)
      onDone(await retouch.save(mask), mask)
    } catch (failure) {
      setError(userMessage(failure))
      setSaving(false)
    }
  }

  return (
    <BottomSheet
      open={open}
      onClose={close}
      locked={saving}
      title="Retocar o recorte"
      className="lg:w-[min(48rem,92vw)]"
      footer={
        <div className="flex gap-2">
          <Button icon={Undo2} disabled={strokes.length === 0 || saving} onClick={() => setStrokes((list) => list.slice(0, -1))}>
            Desfazer
          </Button>
          <Button variant="primary" loading={saving} disabled={strokes.length === 0} onClick={() => void apply()} className="flex-1">
            Aplicar
          </Button>
        </div>
      }
    >
      <div className="grid gap-4">
        {scene ? <Painter scene={scene} strokes={strokes} erase={tool === 'erase'} size={size / 100} onStroke={(stroke) => setStrokes((list) => [...list, stroke])} /> : !error && <p className="p-8 text-center text-secondary text-fg-muted">Abrindo a foto…</p>}
        {error && (
          <Alert variant="error" title="Não foi possível retocar">
            {error}
          </Alert>
        )}
        <SegmentedControl label="Pincel" hideLabel options={TOOLS} value={tool} columns={2} onChange={setTool} />
        <Slider label="Tamanho do pincel" min={1} max={40} value={size} onChange={setSize} />
        <p className="text-caption font-normal text-fg-subtle">Passe o dedo ou o mouse sobre a foto. Com dois dedos, amplie para acertar os detalhes.</p>
      </div>
    </BottomSheet>
  )
}
