import { useMemo, useReducer } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { planCollage, resolveLayout, type CollageMode } from '../../../core/image/collage'
import { CollageCanvas } from './CollageCanvas'
import { INITIAL_COLLAGE_STATE, collageReducer, type PhotoSize } from './collage-state'
import type { CollagePhotoView } from './useCollage'

const SIZES: PhotoSize[] = [
  { id: 'a', width: 600, height: 400 },
  { id: 'b', width: 600, height: 400 },
]

function pixel(): string {
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  return canvas.toDataURL('image/png')
}

/** A colagem com o estado de verdade (o mesmo redutor da página), sem a base de arquivos. */
function Harness({ mode }: { mode: CollageMode }) {
  const [state, dispatch] = useReducer(collageReducer, INITIAL_COLLAGE_STATE, (initial) => collageReducer(collageReducer(initial, { type: 'sync', photos: SIZES }), { type: 'mode', mode }))
  const previewUrl = useMemo(() => pixel(), [])
  const photos = (state.mode === 'grid' ? state.order : state.stack).flatMap((id): CollagePhotoView[] => {
    const size = SIZES.find((item) => item.id === id)
    const framing = state.framing[id]
    const placement = state.placement[id]
    return size && framing && placement ? [{ id, name: `${id}.png`, previewUrl, width: size.width, height: size.height, framing, placement }] : []
  })
  const plan = planCollage({ mode: state.mode, ratio: state.ratio, layoutId: resolveLayout(photos.length, state.layouts[photos.length])?.id, photos, style: state.style })
  return (
    <div style={{ width: 320 }}>
      <CollageCanvas collage={{ plan, photos, state, dispatch }} disabled={false} onAnnounce={() => {}} />
    </div>
  )
}

// Eventos sintéticos não criam ponteiros de verdade, e o navegador recusa prender um ponteiro que não existe. Aqui,
// prender é guardar quem prendeu; o mover e o soltar vão para ele, e soltar libera (como o navegador faz).
const captured = new Map<number, Element>()

beforeEach(() => {
  vi.spyOn(Element.prototype, 'setPointerCapture').mockImplementation(function capture(this: Element, id: number) {
    captured.set(id, this)
  })
  vi.spyOn(Element.prototype, 'hasPointerCapture').mockImplementation(function has(this: Element, id: number) {
    return captured.get(id) === this
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  captured.clear()
})

type At = { x: number; y: number }

function send(type: 'pointerdown' | 'pointermove' | 'pointerup', at: At, pointerId: number) {
  const target = (type === 'pointerdown' ? null : captured.get(pointerId)) ?? document.elementFromPoint(at.x, at.y)
  if (!target) throw new Error('nada no ponto')
  target.dispatchEvent(
    new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId, pointerType: 'touch', isPrimary: pointerId === 1, clientX: at.x, clientY: at.y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 }),
  )
  if (type === 'pointerup') captured.delete(pointerId)
}

const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))

const photo = (name: string) => document.querySelector<HTMLElement>(`button[aria-label^="Foto"][aria-label$=": ${name}.png"]`) as HTMLElement
const board = () => document.querySelector<HTMLElement>('[role="group"][aria-label^="Prévia da colagem"]') as HTMLElement

function centerOf(element: Element): At {
  const box = element.getBoundingClientRect()
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
}

/** Um ponto do fundo (sem foto em cima). */
function backgroundPoint(): At {
  const box = board().getBoundingClientRect()
  for (const at of [
    { x: box.left + 3, y: box.top + 3 },
    { x: box.right - 3, y: box.top + 3 },
    { x: box.left + 3, y: box.bottom - 3 },
    { x: box.right - 3, y: box.bottom - 3 },
  ]) {
    if (document.elementFromPoint(at.x, at.y) === board()) return at
  }
  throw new Error('sem fundo à mostra')
}

async function walk(from: At, by: At, pointerId: number, steps = 4) {
  for (let step = 1; step <= steps; step += 1) {
    send('pointermove', { x: from.x + (by.x * step) / steps, y: from.y + (by.y * step) / steps }, pointerId)
    await frame()
  }
}

describe('CollageCanvas, na grade', () => {
  it('atrás de uma foto transparente aparece a cor da colagem, como no arquivo', async () => {
    await render(<Harness mode="grid" />)
    // A cor do quadro é a escolhida; o espaço de cada foto não põe outra por cima.
    expect(getComputedStyle(board()).backgroundColor).toBe('rgb(255, 255, 255)')
    expect(getComputedStyle(photo('a')).backgroundColor).toBe('rgba(0, 0, 0, 0)')
  })
})

describe('CollageCanvas, estilo livre: dois dedos', () => {
  it('o segundo dedo no fundo não desmarca a foto que o primeiro move', async () => {
    await render(<Harness mode="free" />)
    const start = centerOf(photo('a'))
    send('pointerdown', start, 1)
    await walk(start, { x: 30, y: 0 }, 1)
    const away = backgroundPoint()
    send('pointerdown', away, 2)
    send('pointerup', away, 2)
    await frame()
    await walk({ x: start.x + 30, y: start.y }, { x: 30, y: 0 }, 1)
    send('pointerup', { x: start.x + 60, y: start.y }, 1)
    await frame()
    expect(photo('a').getAttribute('aria-pressed')).toBe('true')
    expect(centerOf(photo('a')).x - start.x).toBeCloseTo(60, 0)
  })

  it('o segundo dedo em outra foto não rouba o gesto: a primeira continua andando e a outra não é marcada', async () => {
    await render(<Harness mode="free" />)
    const start = centerOf(photo('a'))
    const other = centerOf(photo('b'))
    send('pointerdown', start, 1)
    await walk(start, { x: 20, y: 0 }, 1)
    send('pointerdown', other, 2)
    send('pointerup', other, 2)
    await frame()
    await walk({ x: start.x + 20, y: start.y }, { x: 20, y: 0 }, 1)
    send('pointerup', { x: start.x + 40, y: start.y }, 1)
    await frame()
    expect(photo('a').getAttribute('aria-pressed')).toBe('true')
    expect(photo('b').getAttribute('aria-pressed')).toBe('false')
    expect(centerOf(photo('a')).x - start.x).toBeCloseTo(40, 0)
  })

  it('o segundo dedo entra na pinça de onde a foto está, mesmo com o último movimento ainda esperando o quadro', async () => {
    await render(<Harness mode="free" />)
    const start = centerOf(photo('a'))
    send('pointerdown', start, 1)
    await frame()
    // O primeiro dedo anda 40 px e o segundo encosta antes do quadro seguinte (dedos rápidos no celular).
    send('pointermove', { x: start.x + 40, y: start.y }, 1)
    const second = { x: start.x + 40, y: start.y + 12 }
    send('pointerdown', second, 2)
    await frame()
    // A pinça começa parada: a foto fica onde o primeiro dedo a deixou, sem voltar.
    send('pointermove', second, 2)
    await frame()
    expect(centerOf(photo('a')).x - start.x).toBeCloseTo(40, 0)
    send('pointerup', second, 2)
    send('pointerup', { x: start.x + 40, y: start.y }, 1)
    await frame()
  })

  it('um gesto que perdeu o ponteiro sem o soltar (a foto saiu no meio) não trava os próximos toques', async () => {
    await render(<Harness mode="free" />)
    send('pointerdown', centerOf(photo('a')), 1)
    // O navegador libera o ponteiro sem mandar o soltar para a colagem.
    captured.delete(1)
    const start = centerOf(photo('b'))
    send('pointerdown', start, 2)
    await walk(start, { x: -25, y: 0 }, 2)
    send('pointerup', { x: start.x - 25, y: start.y }, 2)
    await frame()
    expect(photo('b').getAttribute('aria-pressed')).toBe('true')
    expect(centerOf(photo('b')).x - start.x).toBeCloseTo(-25, 0)
  })
})

describe('CollageCanvas, grade: um dedo enquadra', () => {
  it('outro dedo em outro espaço não rouba o enquadrar', async () => {
    await render(<Harness mode="grid" />)
    const cell = photo('a')
    const image = () => cell.querySelector('img')?.style.left ?? ''
    const start = centerOf(cell)
    const before = image()
    send('pointerdown', start, 1)
    await walk(start, { x: 10, y: 0 }, 1)
    const halfway = image()
    send('pointerdown', centerOf(photo('b')), 2)
    await walk({ x: start.x + 10, y: start.y }, { x: 10, y: 0 }, 1)
    send('pointerup', centerOf(photo('b')), 2)
    send('pointerup', { x: start.x + 20, y: start.y }, 1)
    await frame()
    expect(halfway).not.toBe(before)
    expect(image()).not.toBe(halfway)
    expect(photo('a').getAttribute('aria-pressed')).toBe('false')
    expect(photo('b').getAttribute('aria-pressed')).toBe('false')
  })
})
